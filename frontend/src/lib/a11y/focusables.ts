const SELECTOR = "a[href],button,input,select,textarea,summary,[tabindex]";

/**
 * Elements a keyboard user can really land on inside `root`, in DOM order.
 * Skips disabled and hidden controls and anything inside a collapsed <details> (except its <summary>),
 * which a plain querySelectorAll would wrongly count as the "last" element and break focus traps.
 */
export function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(SELECTOR)).filter((el) => {
    if ((el as HTMLButtonElement).disabled) return false;
    if (el.getAttribute("tabindex") === "-1") return false;
    if (el.closest("[hidden],[inert]")) return false;
    const details = el.closest("details");
    if (details && !details.open && el.tagName !== "SUMMARY") return false;
    if (details && !details.open && el.tagName === "SUMMARY" && el.parentElement !== details) return false;
    return el.getClientRects().length > 0;
  });
}
