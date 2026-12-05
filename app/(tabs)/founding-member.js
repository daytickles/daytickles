// app/(tabs)/founding-member.js
//
// Moji Quest (Founding Member) is retired (2026-12-05; see
// full_use_and_invites_spec.md). The route stays so an old link or a
// stale navigation lands on Home instead of a missing screen. The
// founding_member_* tables and functions stay on the server until the
// clean-up migration.

import { Redirect } from 'expo-router';

export default function FoundingMember() {
  return <Redirect href="/home" />;
}
