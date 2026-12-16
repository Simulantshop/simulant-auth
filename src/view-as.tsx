"use client";
// "Vis som rolle" i appernes UI. To komponenter, der deler tilstand og skift:
//
//   <ViewAsSwitcher/>  vælgeren til brugermenuen eller toppen af sidebaren ("Vis som [rolle]").
//   <ViewAsBanner/>    rolig bjælke øverst på hver side, mens man ser som en anden rolle:
//                      "Du ser Simulant som Elev · Tilbage til vejleder".
//
// Brug (server-komponent, fx root-layoutet):
//   const va = await getViewAs({ session, realRole, headers: await headers() });
//   <ViewAsBanner canViewAs={va.canViewAs} viewAsRole={va.viewAsRole} selfRole={va.selfRole} />
//   <ViewAsSwitcher canViewAs={va.canViewAs} viewAsRole={va.viewAsRole} selfRole={va.selfRole} compact />
// Vælgeren viser kun roller under brugerens egen (`selfRole`: superadmin, vejleder eller
// elevansvarlig). Uden `selfRole` spørger komponenterne login-værten (GET /api/auth/view-as);
// uden props helt viser de intet, før login-værten har svaret, og intet for elever.
// Skift kalder POST /api/auth/view-as og genindlæser siden.
// Ingen afhængigheder ud over React; stilen er inline, så den passer i alle apps.

import * as React from "react";
import { ROLE_LABELS_DA, backToLabel, isViewAsRole, roleRank, viewAsOptionsFor, type ViewAsRole } from "./view-as-logic";
import type { Role } from "./permissions";

export interface ViewAsSwitcherProps {
  /** Om brugeren må skifte (fra getViewAs på serveren). Udeladt = komponenten spørger selv. */
  canViewAs?: boolean;
  /** Den valgte visning (fra getViewAs). */
  viewAsRole?: ViewAsRole | null;
  /**
   * Brugerens egen rolle (fra getViewAs/getAppViewAs: `selfRole`). Bestemmer hvilke roller der kan
   * vælges (kun lavere) og teksten "Tilbage til …". Udeladt = komponenten spørger login-værten.
   */
  selfRole?: Role | null;
  /** Login-værten. Standard: NEXT_PUBLIC_BETTER_AUTH_URL, ellers https://login.simulant.shop. */
  authUrl?: string;
  /**
   * Kun "Vis som [rolle]" (til brugermenu/sidebar), også mens man ser som en anden rolle.
   * Brug det sammen med <ViewAsBanner/>, der så viser "Du ser Simulant som …".
   */
  compact?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export type ViewAsBannerProps = Omit<ViewAsSwitcherProps, "compact">;

const DEFAULT_AUTH_URL = "https://login.simulant.shop";

function authBase(authUrl?: string): string {
  const env = typeof process !== "undefined" ? process.env?.NEXT_PUBLIC_BETTER_AUTH_URL : undefined;
  return (authUrl || env || DEFAULT_AUTH_URL).replace(/\/+$/, "");
}

/** Teksten i banneret (ren funktion, så apps kan teste den). */
export function viewAsBannerText(role: ViewAsRole): string {
  return `Du ser Simulant som ${ROLE_LABELS_DA[role]}`;
}

type ViewAsClientState = { canViewAs: boolean; viewAsRole: ViewAsRole | null; selfRole: Role };

function asSelfRole(value: unknown): Role | null {
  return typeof value === "string" && roleRank(value) != null ? (value as Role) : null;
}

/** Fælles tilstand + skift for vælger og banner. */
function useViewAs(props: ViewAsSwitcherProps) {
  const base = authBase(props.authUrl);
  // Uden selfRole fra serveren antages superadmin (som før), indtil login-værten har svaret.
  const fromProps = (): ViewAsClientState | null =>
    props.canViewAs === undefined
      ? null
      : { canViewAs: props.canViewAs, viewAsRole: props.viewAsRole ?? null, selfRole: asSelfRole(props.selfRole) ?? "superadmin" };
  const [state, setState] = React.useState<ViewAsClientState | null>(fromProps);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Nye props fra serveren (fx efter router.refresh) vinder.
  React.useEffect(() => {
    const s = fromProps();
    if (s) setState(s);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.canViewAs, props.viewAsRole, props.selfRole]);

  // Spørg login-værten, når serveren ikke har givet tilstanden (eller ikke brugerens egen rolle).
  const needsFetch = props.canViewAs === undefined || (props.canViewAs === true && props.selfRole === undefined);
  React.useEffect(() => {
    if (!needsFetch) return;
    let alive = true;
    // Har serveren allerede givet tilstanden, beholdes den ved fejl (kun selfRole mangler).
    const none: ViewAsClientState | null =
      props.canViewAs === undefined ? { canViewAs: false, viewAsRole: null, selfRole: "superadmin" } : null;
    fetch(`${base}/api/auth/view-as`, { credentials: "include" })
      .then(async (res): Promise<ViewAsClientState | null> => {
        if (!res.ok) return res.status === 403 ? { canViewAs: false, viewAsRole: null, selfRole: "superadmin" } : none;
        const data = (await res.json()) as { canViewAs?: boolean; viewAsRole?: unknown; selfRole?: unknown };
        return {
          canViewAs: !!data.canViewAs,
          viewAsRole: isViewAsRole(data.viewAsRole) ? data.viewAsRole : null,
          selfRole: asSelfRole(data.selfRole) ?? "superadmin",
        };
      })
      .catch(() => none)
      .then((s) => {
        if (alive && s) setState(s);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, needsFetch]);

  const change = React.useCallback(
    async (role: ViewAsRole | null) => {
      setBusy(true);
      setError(null);
      try {
        const res = await fetch(`${base}/api/auth/view-as`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role }),
        });
        if (!res.ok) throw new Error(String(res.status));
        window.location.reload();
      } catch {
        setError("Det lykkedes ikke at skifte. Prøv igen.");
        setBusy(false);
      }
    },
    [base],
  );

  return { state, busy, error, change };
}

const wrap: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  fontSize: 13,
  lineHeight: "20px",
  fontFamily: "inherit",
  color: "inherit",
};

const viewingWrap: React.CSSProperties = {
  ...wrap,
  padding: "4px 6px 4px 10px",
  borderRadius: 999,
  background: "#FEF3C7",
  color: "#78350F",
  border: "1px solid #FCD34D",
};

const chipStyle: React.CSSProperties = {
  font: "inherit",
  fontSize: 12,
  lineHeight: "18px",
  color: "inherit",
  background: "transparent",
  border: "1px solid rgba(0,0,0,0.15)",
  borderRadius: 999,
  padding: "1px 9px",
  cursor: "pointer",
  whiteSpace: "nowrap",
};

const chipActive: React.CSSProperties = {
  ...chipStyle,
  background: "rgba(0,0,0,0.08)",
  borderColor: "rgba(0,0,0,0.3)",
  fontWeight: 600,
  cursor: "default",
};

const backButton: React.CSSProperties = {
  font: "inherit",
  color: "inherit",
  background: "rgba(255,255,255,0.7)",
  border: "1px solid #FCD34D",
  borderRadius: 999,
  padding: "2px 10px",
  cursor: "pointer",
};

const bannerStyle: React.CSSProperties = {
  position: "sticky",
  top: 0,
  zIndex: 70,
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  width: "100%",
  boxSizing: "border-box",
  padding: "6px 16px",
  fontSize: 13,
  lineHeight: "20px",
  fontFamily: "inherit",
  background: "#FEF3C7",
  color: "#78350F",
  borderBottom: "1px solid #FCD34D",
};

const linkButton: React.CSSProperties = {
  font: "inherit",
  color: "inherit",
  background: "none",
  border: 0,
  padding: 0,
  textDecoration: "underline",
  textUnderlineOffset: 2,
  cursor: "pointer",
  fontWeight: 600,
};

// Få roller = knapper i stedet for en dropdown (ejerkrav: ingen native <select>).
// Kun egen rolle og rollerne under den (en vejleder ser Vejleder, Elevansvarlig og Elev).
function RoleSelect(props: {
  current: ViewAsRole | null;
  selfRole: Role;
  busy: boolean;
  onChange: (role: ViewAsRole | null) => void;
  label?: string;
  /** Kun de andre roller (banneret viser den aktuelle i teksten). */
  othersOnly?: boolean;
}) {
  const options: (ViewAsRole | null)[] = [null, ...viewAsOptionsFor(props.selfRole)];
  return (
    <span role="group" aria-label={props.label ?? "Vis som"} style={{ display: "inline-flex", flexWrap: "wrap", gap: 4 }}>
      {options
        .filter((r) => !props.othersOnly || (r !== props.current && r !== null))
        .map((r) => {
          const active = r === props.current;
          return (
            <button
              key={r ?? "self"}
              type="button"
              aria-pressed={active}
              disabled={props.busy}
              onClick={() => {
                if (!active) props.onChange(r);
              }}
              style={active ? chipActive : chipStyle}
            >
              {ROLE_LABELS_DA[r ?? props.selfRole]}
            </button>
          );
        })}
    </span>
  );
}

export function ViewAsSwitcher(props: ViewAsSwitcherProps) {
  const { state, busy, error, change } = useViewAs(props);
  if (!state?.canViewAs || viewAsOptionsFor(state.selfRole).length === 0) return null;
  const current = state.viewAsRole;
  const select = <RoleSelect current={current} selfRole={state.selfRole} busy={busy} onChange={(r) => void change(r)} />;

  if (current && !props.compact) {
    return (
      <span className={props.className} style={{ ...viewingWrap, ...props.style }} role="status" data-view-as={current}>
        <span>
          Du ser Simulant som <strong>{ROLE_LABELS_DA[current]}</strong>
        </span>
        {select}
        <button type="button" disabled={busy} onClick={() => void change(null)} style={backButton}>
          {backToLabel(state.selfRole)}
        </button>
        {error ? <span style={{ color: "#B91C1C" }}>{error}</span> : null}
      </span>
    );
  }

  return (
    <span
      className={props.className}
      style={{ ...wrap, flexWrap: "wrap", ...props.style }}
      data-view-as={current ?? "self"}
    >
      <span style={{ display: "inline-flex", alignItems: "center", flexWrap: "wrap", gap: 6, minWidth: 0 }}>
        <span style={{ opacity: 0.75 }}>Vis som</span>
        {select}
      </span>
      {error ? <span style={{ color: "#B91C1C" }}>{error}</span> : null}
    </span>
  );
}

/**
 * Bjælke øverst på siden, kun mens brugeren ser Simulant som en anden rolle. Læg den i
 * root-layoutet (før resten af indholdet), så den står på alle sider.
 */
export function ViewAsBanner(props: ViewAsBannerProps) {
  const { state, busy, error, change } = useViewAs(props);
  if (!state?.canViewAs || !state.viewAsRole) return null;
  const current = state.viewAsRole;
  const others = viewAsOptionsFor(state.selfRole).filter((r) => r !== current);
  return (
    <div
      className={props.className}
      style={{ ...bannerStyle, ...props.style }}
      role="status"
      data-view-as-banner={current}
    >
      <span>
        Du ser Simulant som <strong>{ROLE_LABELS_DA[current]}</strong>
      </span>
      <span aria-hidden="true">·</span>
      <button type="button" disabled={busy} onClick={() => void change(null)} style={linkButton}>
        {backToLabel(state.selfRole)}
      </button>
      {others.length > 0 ? (
        <>
          <span style={{ opacity: 0.8 }}>Skift til</span>
          <RoleSelect
            current={current}
            selfRole={state.selfRole}
            busy={busy}
            onChange={(r) => void change(r)}
            label="Skift rolle"
            othersOnly
          />
        </>
      ) : null}
      {error ? <span style={{ color: "#B91C1C" }}>{error}</span> : null}
    </div>
  );
}

export default ViewAsSwitcher;
