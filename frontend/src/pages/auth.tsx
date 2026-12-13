import { useState, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { publicApi } from '../api';
import lakeside from '../assets/lakeside.jpg';
import tower from '../assets/tower.jpg';
import { useSession } from '../session';
import { Brand, Field, Form } from '../ui';

export function AuthCard(props: { title: string; lead?: string; photo?: string; children: ReactNode }) {
  return (
    <main className="split">
      <div className="photo" style={{ backgroundImage: `url(${props.photo ?? tower})` }}>
        <Brand />
        <div className="caption">
          <p>One system to run a residential society</p>
          <span>Members, access and records in one place.</span>
        </div>
      </div>
      <div className="panel">
        <div className="form-wrap">
          <Brand className="compact" />
          <h1>{props.title}</h1>
          {props.lead && <p className="muted lead">{props.lead}</p>}
          {props.children}
        </div>
      </div>
    </main>
  );
}

export const PasswordInput = ({ name = 'password', isNew = false }) => (
  <input
    name={name}
    type="password"
    required
    minLength={isNew ? 10 : undefined}
    maxLength={128}
    autoComplete={isNew ? 'new-password' : 'current-password'}
  />
);

export function LoginPage() {
  const { me, signIn } = useSession();
  const notice = useLocation().state?.notice as string | undefined;
  if (me) return <Navigate to="/home" replace />;
  return (
    <AuthCard title="Welcome back" lead="Sign in to your society." photo={lakeside}>
      {notice && <div className="note success">{notice}</div>}
      <Form button="Sign in" submit={(d) => signIn(d.email!, d.password!, d.code)}>
        <Field label="Email"><input name="email" type="email" required autoComplete="username" /></Field>
        <Field label="Password"><PasswordInput /></Field>
        <Field label="Security code (platform owner only)">
          <input name="code" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" />
        </Field>
      </Form>
      <p><Link to="/forgot-password">Forgot your password?</Link></p>
      <p>New resident? <Link to="/join">Register for your flat</Link></p>
    </AuthCard>
  );
}

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  return (
    <AuthCard title="Reset your password" lead="We will email you a link that works once.">
      {sent ? (
        <div className="note success">If an account exists for that email, a reset link is on its way.</div>
      ) : (
        <Form
          button="Send reset link"
          submit={async (d) => {
            await publicApi('/auth/password/forgot', { email: d.email });
            setSent(true);
          }}
        >
          <Field label="Email"><input name="email" type="email" required autoComplete="username" /></Field>
        </Form>
      )}
      <p><Link to="/login">Back to sign in</Link></p>
    </AuthCard>
  );
}

/** Shared by the two pages opened from an emailed link. */
function useLinkToken() {
  const token = useSearchParams()[0].get('token');
  const { forget } = useSession();
  const navigate = useNavigate();
  const finish = (notice: string) => {
    forget();
    navigate('/login', { replace: true, state: { notice } });
  };
  return { token, finish };
}

const BadLink = () => (
  <div className="note error">This link is incomplete. Open the full link from your email.</div>
);

function matching(data: Record<string, string>) {
  if (data.password !== data.repeat) throw new Error('The two passwords do not match');
  return data.password!;
}

export function ResetPasswordPage() {
  const { token, finish } = useLinkToken();
  return (
    <AuthCard title="Choose a new password">
      {!token ? <BadLink /> : (
        <Form
          button="Save password"
          submit={async (d) => {
            await publicApi('/auth/password/reset', { token, password: matching(d) });
            finish('Password changed. Sign in with the new one.');
          }}
        >
          <Field label="New password (at least 10 characters)"><PasswordInput isNew /></Field>
          <Field label="Repeat new password"><PasswordInput name="repeat" isNew /></Field>
        </Form>
      )}
    </AuthCard>
  );
}

export function AcceptInvitePage() {
  const { token, finish } = useLinkToken();
  const [existing, setExisting] = useState(false);
  return (
    <AuthCard title="Accept your invitation">
      {!token ? <BadLink /> : (
        <>
          <label className="check">
            <input type="checkbox" checked={existing} onChange={(e) => setExisting(e.target.checked)} />
            I already have a SocietyHub account
          </label>
          <Form
            key={String(existing)}
            button="Accept invitation"
            submit={async (d) => {
              const password = existing ? d.password! : matching(d);
              await publicApi('/auth/invitations/accept', { token, password });
              finish('Invitation accepted. Sign in to continue.');
            }}
          >
            <Field label={existing ? 'Your current password' : 'Create a password (at least 10 characters)'}>
              <PasswordInput isNew={!existing} />
            </Field>
            {!existing && <Field label="Repeat password"><PasswordInput name="repeat" isNew /></Field>}
          </Form>
        </>
      )}
    </AuthCard>
  );
}
