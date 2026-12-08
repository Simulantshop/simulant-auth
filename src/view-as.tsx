"use client";
// <ViewAsSwitcher/>: lille vælger til appens topbar, så en superadmin på sin egen konto kan se
// Simulant som Lærer, Elevansvarlig eller Elev (til demoer) og tilbage. Vises kun for superadmins.
//
// Brug (server-komponent i topbaren):
//   const va = await getViewAs({ session, realRole, headers: await headers() });
//   <ViewAsSwitcher canViewAs={va.canViewAs} viewAsRole={va.viewAsRole} />
// Uden props spørger komponenten selv login-værten (GET /api/auth/view-as) og viser intet, hvis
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
  className?: string;
  style?: React.CSSProperties;
}

const DEFAULT_AUTH_URL = "https://login.simulant.shop";

function authBase(authUrl?: string): string {
  const env = typeof process !== "undefined" ? process.env?.NEXT_PUBLIC_BETTER_AUTH_URL : undefined;
  return (authUrl || env || DEFAULT_AUTH_URL).replace(/\/+$/, "");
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

const selectStyle: React.CSSProperties = {
  font: "inherit",
  color: "inherit",
  background: "transparent",
  border: "1px solid rgba(0,0,0,0.15)",
  borderRadius: 6,
  padding: "2px 6px",
  cursor: "pointer",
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

export function ViewAsSwitcher(props: ViewAsSwitcherProps) {
  const base = authBase(props.authUrl);
  const [state, setState] = React.useState<{ canViewAs: boolean; viewAsRole: ViewAsRole | null } | null>(
    props.canViewAs === undefined ? null : { canViewAs: props.canViewAs, viewAsRole: props.viewAsRole ?? null },
  );
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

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

  if (!state?.canViewAs) return null;
  const current = state.viewAsRole;

  const select = (
    <select
      aria-label="Vis som"
      value={current ?? "superadmin"}
      disabled={busy}
      onChange={(e) => {
        const v = e.target.value;
        void change(isViewAsRole(v) ? v : null);
      }}
      style={selectStyle}
    >
      <option value="superadmin">{ROLE_LABELS_DA.superadmin}</option>
      {VIEW_AS_ROLES.map((r) => (
        <option key={r} value={r}>
          {ROLE_LABELS_DA[r]}
        </option>
      ))}
    </select>
  );

  if (current) {
    return (
      <span className={props.className} style={{ ...viewingWrap, ...props.style }} role="status" data-view-as={current}>
        <span>
          Du ser Simulant som <strong>{ROLE_LABELS_DA[current]}</strong>
        </span>
        {select}
        <button type="button" disabled={busy} onClick={() => void change(null)} style={backButton}>
          Tilbage til Superadmin
        </button>
        {error ? <span style={{ color: "#B91C1C" }}>{error}</span> : null}
      </span>
    );
  }

  return (
    <span className={props.className} style={{ ...wrap, ...props.style }} data-view-as="self">
      <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
        <span style={{ opacity: 0.75 }}>Vis som</span>
        {select}
      </label>
      {error ? <span style={{ color: "#B91C1C" }}>{error}</span> : null}
    </span>
  );
}

export default ViewAsSwitcher;
