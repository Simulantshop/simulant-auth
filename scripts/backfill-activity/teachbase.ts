import type { BackfillEvent, Extractor, Ctx } from "./types";

/**
 * Teachbase: ingen audit-tabel; afledt fra domænetabellerne som live
 * (simulant-teachbase src/lib/activity-map.ts):
 * - share_links → share.created (teacher_user_id, created_at). Slettede
 *   delinger tæller stadig som oprettet.
 * - share_responses med stack_user_id → submittedAction(link.kind)
 *   (quiz.answered, practice.submitted, …). Anonyme svar (kun navn) logges
 *   heller ikke live og springes over.
 * share.closed/reopened/deleted og responses_deleted har intet tidspunkt/aktør
 * gemt (closed er kun et flag), så de er ikke med.
 *
 * Org: live bruges sessionens aktive organisation, som ikke er gemt. Svar:
 * den ene organisation eleven deler med lærerens deling, ellers elevens eneste
 * medlemskab. Deling: lærerens eneste medlemskab. Ellers springes rækken over.
 */
function submittedAction(kind: string): string {
  switch (kind) {
    case "quiz_share": return "quiz.answered";
    case "practice": return "practice.submitted";
    case "reflection": return "reflection.submitted";
    case "lesson_bundle": return "lesson.task_answered";
    default: return "exercise.completed"; // scam_or_not, exif_inspect, password_strength
  }
}

function onlyOrg(ctx: Ctx, userId: string, teacherId?: string | null): string {
  const mine = ctx.orgsOfUser(userId);
  if (teacherId) {
    const theirs = new Set(ctx.orgsOfUser(teacherId));
    const shared = mine.filter((o) => theirs.has(o));
    if (shared.length === 1) return shared[0];
  }
  return mine.length === 1 ? mine[0] : "";
}

export const teachbase: Extractor = {
  app: "teachbase",
  db: "teachbase",
  async run(ctx) {
    const [links, responses] = await Promise.all([
      ctx.q("select token, kind, title, teacher_user_id, created_at from share_links"),
      ctx.q("select id, token, stack_user_id, user_email, bundle_block_id, score_pct, created_at from share_responses where stack_user_id is not null"),
    ]);
    const byToken = new Map(links.map((l) => [String(l.token), l]));
    const out: BackfillEvent[] = [];

    for (const l of links) {
      const user = ctx.userById(l.teacher_user_id);
      const at = ctx.ms(l.created_at);
      if (!user || at == null) continue;
      out.push({
        action: "share.created",
        userId: user.id,
        organizationId: onlyOrg(ctx, user.id),
        createdAt: at,
        source: `share_links:${l.token}`,
        target: { type: "share", id: String(l.token), label: (l.title as string) ?? null },
        metadata: { kind: l.kind },
      });
    }

    for (const r of responses) {
      const link = byToken.get(String(r.token));
      const user = ctx.userById(r.stack_user_id) ?? ctx.userByEmail(r.user_email);
      const at = ctx.ms(r.created_at);
      if (!link || !user || at == null) continue;
      out.push({
        action: submittedAction(String(link.kind)),
        userId: user.id,
        organizationId: onlyOrg(ctx, user.id, link.teacher_user_id as string | null),
        createdAt: at,
        source: `share_responses:${r.id}`,
        target: { type: "share", id: String(r.token), label: (link.title as string) ?? null },
        metadata: { kind: link.kind, score: r.score_pct ?? null, ...(r.bundle_block_id != null ? { bundleBlockId: r.bundle_block_id } : {}) },
      });
    }
    return out;
  },
};
