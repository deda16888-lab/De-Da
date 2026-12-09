import { eq, asc, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { authorizedEmails, users } from './schema.ts';

export interface DbUser {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  role: string;
  authorized: boolean;
  createdAt: Date;
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null
): Promise<DbUser> {
  const normalizedEmail = email.trim().toLowerCase();

  try {
    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (existing.length > 0) {
      const current = existing[0];
      // Check if email was newly added to authorized_emails while user was pending
      let nextAuthorized = current.authorized;
      let nextRole = current.role;
      if (!current.authorized) {
        const invited = await db
          .select()
          .from(authorizedEmails)
          .where(eq(authorizedEmails.email, normalizedEmail))
          .limit(1);
        if (invited.length > 0) {
          nextAuthorized = true;
          nextRole = invited[0].role;
        }
      }

      const updated = await db
        .update(users)
        .set({
          email: normalizedEmail,
          displayName: displayName ?? current.displayName,
          authorized: nextAuthorized,
          role: nextRole,
        })
        .where(eq(users.uid, uid))
        .returning();
      return updated[0];
    }

    // First-user bootstrap + pre-authorized email check inside a transaction
    return await db.transaction(async (tx) => {
      const [{ count }] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(users);

      let isAuthorized = false;
      let role = 'hr';

      if (count === 0) {
        isAuthorized = true;
        role = 'admin';
        await tx
          .insert(authorizedEmails)
          .values({
            email: normalizedEmail,
            role: 'admin',
            addedByUid: uid,
          })
          .onConflictDoNothing({ target: authorizedEmails.email });
      } else {
        const invited = await tx
          .select()
          .from(authorizedEmails)
          .where(eq(authorizedEmails.email, normalizedEmail))
          .limit(1);
        if (invited.length > 0) {
          isAuthorized = true;
          role = invited[0].role;
        }
      }

      const inserted = await tx
        .insert(users)
        .values({
          uid,
          email: normalizedEmail,
          displayName: displayName ?? null,
          role,
          authorized: isAuthorized,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email: normalizedEmail,
            displayName: displayName ?? null,
          },
        })
        .returning();

      return inserted[0];
    });
  } catch (error) {
    console.error('Failed to sync user in PostgreSQL:', error);
    throw new Error('Failed to verify user account.', { cause: error });
  }
}

export async function listTeamAccess() {
  try {
    const [userList, emailList] = await Promise.all([
      db.select().from(users).orderBy(asc(users.createdAt)),
      db.select().from(authorizedEmails).orderBy(asc(authorizedEmails.createdAt)),
    ]);
    return { users: userList, authorizedEmails: emailList };
  } catch (error) {
    console.error('Failed to list team access:', error);
    throw new Error('Failed to load team access list.', { cause: error });
  }
}

export async function addAuthorizedEmail(email: string, role: 'admin' | 'hr', addedByUid: string) {
  const normalized = email.trim().toLowerCase();
  try {
    return await db.transaction(async (tx) => {
      const [entry] = await tx
        .insert(authorizedEmails)
        .values({
          email: normalized,
          role,
          addedByUid,
        })
        .onConflictDoUpdate({
          target: authorizedEmails.email,
          set: { role },
        })
        .returning();

      // Also update matching existing user if already registered
      await tx
        .update(users)
        .set({ authorized: true, role })
        .where(eq(users.email, normalized));

      return entry;
    });
  } catch (error) {
    console.error('Failed to add authorized email:', error);
    throw new Error('Failed to authorize team email.', { cause: error });
  }
}

export async function updateUserAccess(
  targetUserId: number,
  authorized: boolean,
  role: 'admin' | 'hr'
) {
  try {
    return await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(users)
        .set({ authorized, role })
        .where(eq(users.id, targetUserId))
        .returning();

      if (updated) {
        if (authorized) {
          await tx
            .insert(authorizedEmails)
            .values({
              email: updated.email.toLowerCase(),
              role,
            })
            .onConflictDoUpdate({
              target: authorizedEmails.email,
              set: { role },
            });
        } else {
          await tx
            .delete(authorizedEmails)
            .where(eq(authorizedEmails.email, updated.email.toLowerCase()));
        }
      }

      return updated;
    });
  } catch (error) {
    console.error('Failed to update user access:', error);
    throw new Error('Failed to update user access.', { cause: error });
  }
}

export async function removeAuthorizedEmail(entryId: number) {
  try {
    return await db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(authorizedEmails)
        .where(eq(authorizedEmails.id, entryId))
        .returning();

      if (deleted) {
        await tx
          .update(users)
          .set({ authorized: false })
          .where(eq(users.email, deleted.email.toLowerCase()));
      }
      return deleted;
    });
  } catch (error) {
    console.error('Failed to remove authorized email:', error);
    throw new Error('Failed to remove authorized email.', { cause: error });
  }
}
