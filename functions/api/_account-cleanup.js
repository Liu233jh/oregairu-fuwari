// Shared deletion statements only. Callers own identity proof, transaction gate,
// audit and result validation; this module never executes a write itself.
export async function accountCleanup({db,id,email,guarded,assertNone,beforeUserDelete=[]}){
 // Migration 0009 may not yet exist on a legacy deployment. Its AFTER DELETE
 // trigger also removes progress in the user-deletion transaction.
 const hasProgress=!!await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='member_progress'").first();
 const hasWorkspaces=!!await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='article_workspaces'").first();
 return [
  // Do not cascade-delete other authors' responses. Hiding detached orphan
  // replies prevents changing their intended public context.
  guarded(`UPDATE guestbook_entries SET parent_id=NULL,status=CASE WHEN status='deleted' THEN 'deleted' ELSE 'hidden' END,pinned=0,featured=0
    WHERE user_id<>? AND parent_id IN(SELECT id FROM guestbook_entries WHERE user_id=?)`,id,id),
  // Never proceed to cascading root removal if an unrelated response was
  // silently prevented from detaching.
  assertNone('EXISTS(SELECT 1 FROM guestbook_entries WHERE user_id<>? AND parent_id IN(SELECT id FROM guestbook_entries WHERE user_id=?))',id,id),
  guarded('DELETE FROM guestbook_likes WHERE (user_id=? OR entry_id IN(SELECT id FROM guestbook_entries WHERE user_id=?))',id,id),
  guarded('DELETE FROM guestbook_reports WHERE (user_id=? OR entry_id IN(SELECT id FROM guestbook_entries WHERE user_id=?))',id,id),
  assertNone('EXISTS(SELECT 1 FROM guestbook_likes WHERE user_id=? OR entry_id IN(SELECT id FROM guestbook_entries WHERE user_id=?)) OR EXISTS(SELECT 1 FROM guestbook_reports WHERE user_id=? OR entry_id IN(SELECT id FROM guestbook_entries WHERE user_id=?))',id,id,id,id),
  guarded('DELETE FROM guestbook_entries WHERE user_id=?',id),
  guarded('DELETE FROM commission_messages WHERE commission_id IN(SELECT id FROM commissions WHERE user_id=?)',id),
  assertNone('EXISTS(SELECT 1 FROM commission_messages WHERE commission_id IN(SELECT id FROM commissions WHERE user_id=?))',id),
  guarded('DELETE FROM commissions WHERE user_id=?',id),
  guarded('DELETE FROM comments WHERE user_id=?',id),
  guarded('DELETE FROM likes WHERE user_id=?',id),
  guarded('DELETE FROM favorites WHERE user_id=?',id),
  guarded('DELETE FROM member_profiles WHERE user_id=?',id),
  ...(hasProgress?[guarded('DELETE FROM member_progress WHERE user_id=?',id),assertNone('EXISTS(SELECT 1 FROM member_progress WHERE user_id=?)',id)]:[]),
  ...(hasWorkspaces?[guarded('DELETE FROM article_workspaces WHERE owner_id=?',id),assertNone('EXISTS(SELECT 1 FROM article_workspaces WHERE owner_id=?)',id)]:[]),
  guarded('DELETE FROM login_codes WHERE lower(email)=?',email),
  // The phase-one security/device tables are part of the same release gate.
  // Explicit cleanup is intentional even though the new schema declares FKs.
  guarded('DELETE FROM auth_session_devices WHERE session_id IN(SELECT id FROM sessions WHERE user_id=?)',id),
  guarded('DELETE FROM admin_mfa_pending WHERE (user_id=? OR session_id IN(SELECT id FROM sessions WHERE user_id=?))',id,id),
  guarded('DELETE FROM admin_mfa WHERE user_id=?',id),
  guarded('UPDATE admin_security_audit SET actor_user_id=NULL WHERE actor_user_id=?',id),
  assertNone('EXISTS(SELECT 1 FROM auth_session_devices WHERE session_id IN(SELECT id FROM sessions WHERE user_id=?)) OR EXISTS(SELECT 1 FROM admin_mfa_pending WHERE user_id=? OR session_id IN(SELECT id FROM sessions WHERE user_id=?))',id,id,id),
  guarded('DELETE FROM sessions WHERE user_id=?',id),
  assertNone(['guestbook_entries','commissions','comments','likes','favorites','member_profiles','admin_mfa','admin_mfa_pending','sessions'].map(table=>'EXISTS(SELECT 1 FROM '+table+' WHERE user_id=?)').join(' OR ')+' OR EXISTS(SELECT 1 FROM login_codes WHERE lower(email)=?) OR EXISTS(SELECT 1 FROM admin_security_audit WHERE actor_user_id=?)',id,id,id,id,id,id,id,id,id,email,id),
  ...beforeUserDelete,
  guarded('DELETE FROM users WHERE id=?',id),
  assertNone('EXISTS(SELECT 1 FROM users WHERE id=?)',id),
 ];
}
