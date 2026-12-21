import { useState } from 'react';
import { Link } from 'react-router';
import { publicApi } from '../api';
import { RELATION_NAMES } from '../types';
import { Field, Form, Select } from '../ui';
import { AuthCard, PasswordInput } from './auth';

export function JoinPage() {
  const [email, setEmail] = useState('');
  const [done, setDone] = useState(false);
  return (
    <AuthCard title="Register for your flat" lead="You need the join code from your committee. They approve each request.">
      {done ? (
        <div className="note success">Request sent. You can sign in, and your flat appears once the committee approves it.</div>
      ) : !email ? (
        <Form
          button="Email me a code"
          submit={async (d) => {
            await publicApi('/auth/register/code', { email: d.email });
            setEmail(d.email!);
          }}
        >
          <Field label="Email"><input name="email" type="email" required autoComplete="username" /></Field>
        </Form>
      ) : (
        <>
          <p>We sent a six-digit code to <strong>{email}</strong>. <button onClick={() => setEmail('')}>Change</button></p>
          <Form
            button="Send request"
            submit={async (d) => {
              await publicApi('/auth/register', { ...d, email });
              setDone(true);
            }}
          >
            <Field label="Code from your email"><input name="code" required inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" /></Field>
            <Field label="Society join code"><input name="joinCode" required maxLength={20} /></Field>
            <Field label="Tower"><input name="tower" required maxLength={60} /></Field>
            <Field label="Flat number"><input name="flat" required maxLength={20} /></Field>
            <Field label="I am the">
              <Select name="relation">
                {Object.entries(RELATION_NAMES).map(([value, label]) => <option key={value} value={value}>{label === 'Family' ? 'Family member' : label}</option>)}
              </Select>
            </Field>
            <Field label="Your name"><input name="name" required maxLength={120} autoComplete="name" /></Field>
            <Field label="Password (at least 10 characters, or your current one)"><PasswordInput isNew /></Field>
          </Form>
        </>
      )}
      <p><Link to="/login">Back to sign in</Link></p>
    </AuthCard>
  );
}
