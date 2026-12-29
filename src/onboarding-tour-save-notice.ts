// Besked, når en gennemført rundtur ikke kunne gemmes. Rundturens eget kort er lukket på det
// tidspunkt (nextstepjs lukker ved sidste trin), så beskeden tegnes direkte i siden. Den giver altid
// en vej videre: prøv igen, eller fortsæt uden at gemme (så starter rundturen igen næste gang).

export interface TourSaveFailure {
  /** Prøv at gemme igen. true = gemt (og brugeren er sendt videre, hvis der er et næste system). */
  retry: () => Promise<boolean>;
  /** Fortsæt uden at gemme (til næste system, hvis der er et). */
  skip: () => void;
  /** Om `skip` sender brugeren til et andet system. */
  leaves: boolean;
  locale?: string | null;
}

const TEXTS = {
  da: {
    title: "Rundturen blev ikke gemt",
    body: "Vi kunne ikke gemme, at du har gennemført rundturen. Prøv igen. Fortsætter du uden at gemme, starter rundturen igen næste gang.",
    retry: "Prøv igen",
    saving: "Gemmer",
    skip: "Fortsæt uden at gemme",
    close: "Luk",
  },
  en: {
    title: "The tour was not saved",
    body: "We could not save that you have completed the tour. Please try again. If you continue without saving, the tour starts again next time.",
    retry: "Try again",
    saving: "Saving",
    skip: "Continue without saving",
    close: "Close",
  },
} as const;

const NOTICE_ID = "simulant-tour-save-failed";

/** Viser beskeden (kun i browseren; ellers sker der ikke noget). */
export function showTourSaveFailed(failure: TourSaveFailure): void {
  if (typeof document === "undefined" || !document.body) return;
  document.getElementById(NOTICE_ID)?.remove();
  const locale = failure.locale ?? document.documentElement?.lang ?? "da";
  const t = locale.toLowerCase().startsWith("en") ? TEXTS.en : TEXTS.da;

  const box = document.createElement("div");
  box.id = NOTICE_ID;
  box.setAttribute("role", "alertdialog");
  box.setAttribute("aria-labelledby", `${NOTICE_ID}-title`);
  box.setAttribute("aria-describedby", `${NOTICE_ID}-body`);
  Object.assign(box.style, {
    position: "fixed", left: "50%", bottom: "24px", transform: "translateX(-50%)", zIndex: "2147483000",
    boxSizing: "border-box", width: "min(26rem, calc(100vw - 24px))", padding: "16px 18px", borderRadius: "12px",
    background: "#fff", color: "#18181b", boxShadow: "0 12px 40px rgba(0,0,0,.25)", font: "inherit", fontSize: "14px", lineHeight: "1.5",
  });
  const title = document.createElement("p");
  title.id = `${NOTICE_ID}-title`;
  title.textContent = t.title;
  Object.assign(title.style, { margin: "0 0 4px", fontWeight: "600" });
  const body = document.createElement("p");
  body.id = `${NOTICE_ID}-body`;
  body.textContent = t.body;
  Object.assign(body.style, { margin: "0 0 12px" });
  const actions = document.createElement("div");
  Object.assign(actions.style, { display: "flex", flexWrap: "wrap", gap: "8px" });

  const button = (text: string, primary: boolean) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    Object.assign(b.style, {
      minHeight: "44px", padding: "0 16px", border: "0", borderRadius: "8px", cursor: "pointer", font: "inherit", fontWeight: "600",
      background: primary ? "#18181b" : "#f4f4f5", color: primary ? "#fff" : "#18181b",
    });
    return b;
  };
  const retry = button(t.retry, true);
  const skip = button(failure.leaves ? t.skip : t.close, false);
  retry.addEventListener("click", () => {
    retry.disabled = true;
    retry.textContent = t.saving;
    void failure
      .retry()
      .catch(() => false)
      .then((saved) => {
        if (saved) return box.remove();
        retry.disabled = false;
        retry.textContent = t.retry;
      });
  });
  skip.addEventListener("click", () => {
    box.remove();
    failure.skip();
  });
  actions.append(retry, skip);
  box.append(title, body, actions);
  document.body.append(box);
  retry.focus();
}
