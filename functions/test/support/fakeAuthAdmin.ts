import type { AuthAdmin, AuthUser } from '../../src/core/authAdmin';
import { db, one } from '../../src/core/db';

interface AuthRow {
  id: string;
  email: string | null;
  email_confirmed_at: Date | null;
  display_name: string | null;
}

const SELECT = `select id, email, email_confirmed_at, raw_user_meta_data ->> 'display_name' as display_name from auth.users`;
const toUser = (r: AuthRow): AuthUser => ({
  id: r.id,
  email: r.email,
  emailConfirmed: !!r.email_confirmed_at,
  displayName: r.display_name,
});

/** In-process stand-in for the Supabase Auth admin API, over the stubbed auth.users table. */
export function fakeAuthAdmin(): AuthAdmin {
  return {
    async getUserById(uid) {
      const r = await one<AuthRow>(db(), `${SELECT} where id = $1::uuid`, [uid]);
      return r ? toUser(r) : null;
    },
    async getUserByEmail(email) {
      const r = await one<AuthRow>(db(), `${SELECT} where lower(email) = lower($1)`, [email]);
      return r ? toUser(r) : null;
    },
    async createUser({ email, displayName }) {
      const r = await one<AuthRow>(
        db(),
        `insert into auth.users (email, email_confirmed_at, raw_user_meta_data)
         values ($1, now(), jsonb_build_object('display_name', $2::text))
         returning id, email, email_confirmed_at, raw_user_meta_data ->> 'display_name' as display_name`,
        [email, displayName],
      );
      return toUser(r!);
    },
    async setBanned(uid, banned) {
      await db().query(`update auth.users set banned_until = $2::timestamptz where id = $1::uuid`, [
        uid,
        banned ? '2126-01-01T00:00:00Z' : null,
      ]);
    },
    async deleteUser(uid) {
      await db().query(`delete from auth.users where id = $1::uuid`, [uid]);
    },
  };
}
