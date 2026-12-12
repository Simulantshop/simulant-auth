"use client";
// "Vis som rolle" i appernes UI. To komponenter, der deler tilstand og skift:
//
//   <ViewAsSwitcher/>  vælgeren til brugermenuen eller toppen af sidebaren ("Vis som [rolle]").
//   <ViewAsBanner/>    rolig bjælke øverst på hver side, mens man ser som en anden rolle:
//                      "Du ser Simulant som Elev · Tilbage til superadmin".
//
// Brug (server-komponent, fx root-layoutet):
//   const va = await getViewAs({ session, realRole, headers: await headers() });
//   <ViewAsBanner canViewAs={va.canViewAs} viewAsRole={va.viewAsRole} />
//   <ViewAsSwitcher canViewAs={va.canViewAs} viewAsRole={va.viewAsRole} compact />
// Uden props spørger komponenterne selv login-værten (GET /api/auth/view-as) og viser intet, hvis
// brugeren ikke er superadmin. Skift kalder POST /api/auth/view-as og genindlæser siden.
// Ingen afhængigheder ud over React; stilen er inline, så den passer i alle apps.

import * as React from "react";
import { ROLE_LABELS_DA, VIEW_AS_ROLES, isViewAsRole, type ViewAsRole } from "./view-as-logic";

export interface ViewAsSwitcherProps {
  /** Om brugeren må skifte (fra getViewAs på serveren). Udeladt = komponenten spørger selv. */
  canViewAs?: boolean;
  /** Den valgte visning (fra getViewAs). */
  viewAsRole?: ViewAsRole | null;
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

type ViewAsClientState = { canViewAs: boolean; viewAsRole: ViewAsRole | null };

/** Fælles tilstand + skift for vælger og banner. */
function useViewAs(props: ViewAsSwitcherProps) {
  const base = authBase(props.authUrl);
  const [state, setState] = React.useState<ViewAsClientState | null>(
    props.canViewAs === undefined ? null : { canViewAs: props.canViewAs, viewAsRole: props.viewAsRole ?? null },
  );
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Nye props fra serveren (fx efter router.refresh) vinder.
  React.useEffect(() => {
    if (props.canViewAs !== undefined) setState({ canViewAs: props.canViewAs, viewAsRole: props.viewAsRole ?? null });
  }, [props.canViewAs, props.viewAsRole]);

  React.useEffect(() => {
    if (props.canViewAs !== undefined) return;
    let alive = true;
    fetch(`${base}/api/auth/view-as`, { credentials: "include" })
      .then(async (res) => {
        if (!res.ok) return { canViewAs: false, viewAsRole: null };
        const data = (await res.json()) as { canViewAs?: boolean; viewAsRole?: unknown };
        return { canViewAs: !!data.canViewAs, viewAsRole: isViewAsRole(data.viewAsRole) ? data.viewAsRole : null };
      })
      .catch(() => ({ canViewAs: false, viewAsRole: null }))
      .then((s) => {
        if (alive) setState(s);
      });
    return () => {
      alive = false;
    };
  }, [base, props.canViewAs]);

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

// Fire roller = knapper i stedet for en dropdown (ejerkrav: ingen native <select>).
function RoleSelect(props: {
  current: ViewAsRole | null;
  busy: boolean;
  onChange: (role: ViewAsRole | null) => void;
  label?: string;
  /** Kun de andre roller (banneret viser den aktuelle i teksten). */
  othersOnly?: boolean;
}) {
  const options: (ViewAsRole | null)[] = [null, ...VIEW_AS_ROLES];
  return (
    <span role="group" aria-label={props.label ?? "Vis som"} style={{ display: "inline-flex", flexWrap: "wrap", gap: 4 }}>
      {options
        .filter((r) => !props.othersOnly || (r !== props.current && r !== null))
        .map((r) => {
          const active = r === props.current;
          return (
            <button
              key={r ?? "superadmin"}
              type="button"
              aria-pressed={active}
              disabled={props.busy}
              onClick={() => {
                if (!active) props.onChange(r);
              }}
              style={active ? chipActive : chipStyle}
            >
              {ROLE_LABELS_DA[r ?? "superadmin"]}
            </button>
          );
        })}
    </span>
  );
}

export function ViewAsSwitcher(props: ViewAsSwitcherProps) {
  const { state, busy, error, change } = useViewAs(props);
  if (!state?.canViewAs) return null;
  const current = state.viewAsRole;
  const select = <RoleSelect current={current} busy={busy} onChange={(r) => void change(r)} />;

  if (current && !props.compact) {
    return (
      <span className={props.className} style={{ ...viewingWrap, ...props.style }} role="status" data-view-as={current}>
        <span>
          Du ser Simulant som <strong>{ROLE_LABELS_DA[current]}</strong>
        </span>
        {select}
        <button type="button" disabled={busy} onClick={() => void change(null)} style={backButton}>
          Tilbage til superadmin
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
 * Bjælke øverst på siden, kun mens en superadmin ser Simulant som en anden rolle. Læg den i
 * root-layoutet (før resten af indholdet), så den står på alle sider.
 */
export function ViewAsBanner(props: ViewAsBannerProps) {
  const { state, busy, error, change } = useViewAs(props);
  if (!state?.canViewAs || !state.viewAsRole) return null;
  const current = state.viewAsRole;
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
        Tilbage til superadmin
      </button>
      <span style={{ opacity: 0.8 }}>Skift til</span>
      <RoleSelect current={current} busy={busy} onChange={(r) => void change(r)} label="Skift rolle" othersOnly />
      {error ? <span style={{ color: "#B91C1C" }}>{error}</span> : null}
    </div>
  );
}

export default ViewAsSwitcher;
