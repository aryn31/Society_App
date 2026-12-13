import { BadRequestException, Injectable } from '@nestjs/common';
import { isEmail } from 'class-validator';
import { parse } from 'csv-parse/sync';
import { readSheet } from 'read-excel-file/node';
import { AuditService } from '../audit/index.js';
import { DatabaseService } from '../database/index.js';
import { PHONE } from './property.dto.js';

export const MAX_ROWS = 2000;
const MAX_ERRORS = 100;
const COLUMNS = ['tower', 'flat', 'floor', 'type', 'areasqft', 'ownername', 'owneremail', 'ownerphone'] as const;
type Column = (typeof COLUMNS)[number];

interface Line {
  row: number;
  tower: string;
  flat: string;
  floor: number | null;
  type: string | null;
  area: number | null;
  owner: { name: string; email: string | null; phone: string | null } | null;
}

async function readCells(file: Buffer): Promise<string[][]> {
  const isXlsx = file.subarray(0, 2).toString() === 'PK';
  try {
    const rows = isXlsx
      ? await readSheet(file)
      : (parse(file, { bom: true, relax_column_count: true }) as unknown[][]);
    return rows.map((row) => row.map((cell) => String(cell ?? '').trim()));
  } catch {
    throw new BadRequestException('This file could not be read. Upload a .csv or .xlsx file.');
  }
}

/** Checks every row, so one upload reports all the problems at once. */
export function parseRows(cells: string[][]): { lines: Line[]; errors: string[] } {
  const header = (cells[0] ?? []).map((name) => name.toLowerCase().replace(/[^a-z]/g, ''));
  const missing = ['tower', 'flat'].filter((name) => !header.includes(name));
  if (missing.length) return { lines: [], errors: [`The first row must have these columns: ${missing.join(', ')}`] };

  const lines: Line[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  cells.slice(1).forEach((values, index) => {
    if (values.every((value) => !value)) return;
    const row = index + 2;
    const get = (column: Column) => values[header.indexOf(column)] ?? '';
    const fail = (message: string) => errors.push(`Row ${row}: ${message}`);
    const number = (column: Column, label: string, min: number, max: number) => {
      const text = get(column);
      if (!text) return null;
      const value = Number(text);
      if (Number.isInteger(value) && value >= min && value <= max) return value;
      fail(`${label} must be a whole number between ${min} and ${max}`);
      return null;
    };

    const tower = get('tower');
    const flat = get('flat');
    if (!tower || tower.length > 60) fail('tower is required, up to 60 characters');
    if (!flat || flat.length > 20) fail('flat is required, up to 20 characters');
    const key = `${tower}\n${flat}`.toLowerCase();
    if (tower && flat && seen.has(key)) fail(`flat ${tower}-${flat} appears more than once`);
    seen.add(key);

    const name = get('ownername');
    const email = get('owneremail').toLowerCase();
    const phone = get('ownerphone');
    if (!name && (email || phone)) fail('owner name is required with an owner email or phone');
    if (name.length > 120) fail('owner name is too long');
    if (email && !isEmail(email)) fail('owner email is not a valid email address');
    if (phone && !PHONE.test(phone)) fail('owner phone is not a valid phone number');
    const type = get('type');
    if (type.length > 30) fail('type is too long');

    lines.push({
      row,
      tower,
      flat,
      floor: number('floor', 'floor', -5, 200),
      type: type || null,
      area: number('areasqft', 'area sqft', 1, 100_000),
      owner: name ? { name, email: email || null, phone: phone || null } : null,
    });
  });
  if (lines.length > MAX_ROWS) errors.unshift(`A file may have at most ${MAX_ROWS} flats`);
  if (!lines.length && !errors.length) errors.push('The file has no flats');
  return { lines, errors };
}

@Injectable()
export class ImportService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  /** All or nothing: nothing is saved if any row has a problem. */
  async run(societyId: string, file: Buffer, actorUserId: string) {
    const { lines, errors } = parseRows(await readCells(file));
    if (errors.length) throw new BadRequestException(errors.slice(0, MAX_ERRORS));

    return this.db.run({ societyId }, async (tx) => {
      const towers = new Map(
        (await tx.selectFrom('tower').select(['id', 'name']).execute()).map((t) => [t.name.toLowerCase(), t.id]),
      );
      const existing = new Set(
        (await tx.selectFrom('flat').select(['tower_id', 'number']).execute())
          .map((f) => `${f.tower_id}\n${f.number.toLowerCase()}`),
      );
      const clashes = lines
        .filter((l) => existing.has(`${towers.get(l.tower.toLowerCase())}\n${l.flat.toLowerCase()}`))
        .map((l) => `Row ${l.row}: flat ${l.tower}-${l.flat} already exists`);
      if (clashes.length) throw new BadRequestException(clashes.slice(0, MAX_ERRORS));

      let newTowers = 0;
      let owners = 0;
      for (const line of lines) {
        let towerId = towers.get(line.tower.toLowerCase());
        if (!towerId) {
          ({ id: towerId } = await tx.insertInto('tower').values({ society_id: societyId, name: line.tower })
            .returning('id').executeTakeFirstOrThrow());
          towers.set(line.tower.toLowerCase(), towerId);
          newTowers++;
        }
        const flat = await tx.insertInto('flat')
          .values({ society_id: societyId, tower_id: towerId, number: line.flat, floor: line.floor, type: line.type, area_sqft: line.area })
          .returning('id').executeTakeFirstOrThrow();
        if (line.owner) {
          await tx.insertInto('occupancy')
            .values({ society_id: societyId, flat_id: flat.id, relation: 'owner', ...line.owner })
            .execute();
          owners++;
        }
      }
      const result = { towers: newTowers, flats: lines.length, owners };
      await this.audit.record(tx, {
        societyId, actorUserId, action: 'property.imported', entityType: 'society', entityId: societyId, detail: result,
      });
      return result;
    });
  }
}
