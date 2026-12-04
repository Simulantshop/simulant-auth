import type { BackfillEvent, Extractor } from "./types";

/**
 * Chat (hjælpe-chatten): conversations + messages, kun samtaler ejet af en
 * indlogget bruger (user_id = Better-Auth id; anonyme samtaler logges heller
 * ikke live). Mapping som simulant-chat:
 * - messages role=user → question.asked (metadata som questionMetadata:
 *   fromApp, attachments, length – aldrig teksten).
 * - conversations → conversation.started, men KUN samtaler hvor brugeren
 *   faktisk har stillet et spørgsmål. Widget'en opretter tomme samtaler ved
 *   sideindlæsning (tusindvis, 0 beskeder); dem tæller vi ikke som en handling.
 * - messages med feedback (positive/negative) → answer.rated. Tidspunktet for
 *   bedømmelsen er ikke gemt; vi bruger svarets tidspunkt (timeApprox).
 * conversation.deleted kan ikke udledes (rækken er væk).
 * Org: conversations.school_id (aktiv skole ved oprettelse), ellers brugerens
 * eneste medlemskab; live bruges sessionens aktive organisation.
 */
export const chat: Extractor = {
  app: "chat",
  db: "chat",
  async run(ctx) {
    const [convs, msgs] = await Promise.all([
      ctx.q(`select c.id, c.user_id, c.user_email, c.app_slug, c.school_id, c.created_at
               from conversations c
              where c.user_id is not null
                and exists (select 1 from messages m where m.conversation_id = c.id and m.role = 'user')`),
      ctx.q(`select m.id, m.conversation_id, m.role, m.feedback, m.created_at, length(m.content) as len,
                    case when json_valid(m.attachments) then json_array_length(m.attachments) else 0 end as att,
                    case when json_valid(m.context) then json_extract(m.context, '$.app') end as page_app
               from messages m
               join conversations c on c.id = m.conversation_id
              where c.user_id is not null and (m.role = 'user' or m.feedback is not null)`),
    ]);
    const byId = new Map(convs.map((c) => [String(c.id), c]));
    const out: BackfillEvent[] = [];
    const resolve = (c: Record<string, unknown>) => {
      const user = ctx.userById(c.user_id) ?? ctx.userByEmail(c.user_email);
      if (!user) return null;
      let org = c.school_id ? String(c.school_id) : "";
      if (!org) {
        const mine = ctx.orgsOfUser(user.id);
        if (mine.length === 1) org = mine[0];
      }
      return { user, org };
    };

    for (const c of convs) {
      const who = resolve(c);
      const at = ctx.ms(c.created_at);
      if (!who || at == null) continue;
      out.push({
        action: "conversation.started",
        userId: who.user.id,
        organizationId: who.org,
        createdAt: at,
        source: `conversations:${c.id}`,
        target: { type: "conversation", id: String(c.id) },
        metadata: c.app_slug ? { fromApp: c.app_slug } : undefined,
      });
    }

    for (const m of msgs) {
      const c = byId.get(String(m.conversation_id));
      const who = c ? resolve(c) : null;
      const at = ctx.ms(m.created_at);
      if (!c || !who || at == null) continue;
      const target = { type: "conversation", id: String(m.conversation_id) };
      if (m.role === "user") {
        const fromApp = c.app_slug as string | null;
        out.push({
          action: "question.asked",
          userId: who.user.id,
          organizationId: who.org,
          createdAt: at,
          source: `messages:${m.id}`,
          target,
          metadata: {
            ...(fromApp ? { fromApp } : {}),
            ...(m.page_app && m.page_app !== fromApp ? { pageApp: m.page_app } : {}),
            ...(Number(m.att) ? { attachments: Number(m.att) } : {}),
            length: Number(m.len ?? 0),
          },
        });
      } else if (m.feedback === "positive" || m.feedback === "negative") {
        out.push({
          action: "answer.rated",
          userId: who.user.id,
          organizationId: who.org,
          createdAt: at,
          source: `messages:${m.id}:feedback`,
          target,
          metadata: { value: m.feedback, timeApprox: true },
        });
      }
    }
    return out;
  },
};
