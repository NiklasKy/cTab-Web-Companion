/** Keep overflowing map controls reachable with mouse, touch, and keyboard input. */
export function createScrollableToolbar(toolbar: HTMLElement, id = "map-display-controls", name = "map"): HTMLElement {
  const shell = document.createElement("div");
  shell.className = "toolbar-shell";
  toolbar.id = id;

  const createScrollButton = (direction: "left" | "right"): HTMLButtonElement => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "action-button toolbar-scroll-button";
    button.textContent = direction === "left" ? "‹" : "›";
    button.setAttribute("aria-label", `Scroll ${name} controls ${direction}`);
    button.setAttribute("aria-controls", toolbar.id);
    button.title = button.getAttribute("aria-label")!;
    button.hidden = true;
    button.addEventListener("click", () => {
      toolbar.scrollBy({
        left: Math.max(96, toolbar.clientWidth * 0.8) * (direction === "left" ? -1 : 1),
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
      });
    });
    return button;
  };
  const previous = createScrollButton("left");
  const next = createScrollButton("right");
  shell.append(previous, toolbar, next);

  const update = (): void => {
    // Compare with the full shell width, excluding the padding but including
    // space currently occupied by arrows, so resizing can hide them again.
    const style = getComputedStyle(shell);
    const available = shell.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const overflowing = toolbar.scrollWidth > available + 1;
    previous.hidden = !overflowing;
    next.hidden = !overflowing;
    previous.disabled = toolbar.scrollLeft <= 1;
    next.disabled = toolbar.scrollLeft + toolbar.clientWidth >= toolbar.scrollWidth - 1;
  };
  toolbar.addEventListener("scroll", update, { passive: true });
  toolbar.addEventListener("focusin", (event: FocusEvent) => {
    if (event.target instanceof HTMLButtonElement) {
      event.target.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  });
  const resize = new ResizeObserver(update);
  resize.observe(shell);
  resize.observe(toolbar);
  new MutationObserver(update).observe(toolbar, { childList: true });
  window.requestAnimationFrame(update);

  toolbar.addEventListener("wheel", (event: WheelEvent) => {
    if (event.ctrlKey || toolbar.scrollWidth <= toolbar.clientWidth + 1) return;
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? toolbar.clientWidth : 1;
    const target = Math.max(0, Math.min(toolbar.scrollWidth - toolbar.clientWidth, toolbar.scrollLeft + delta * unit));
    if (target === toolbar.scrollLeft) return;
    event.preventDefault();
    toolbar.scrollLeft = target;
  }, { passive: false });

  toolbar.addEventListener("keydown", (event: KeyboardEvent) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const buttons = Array.from(toolbar.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
    const index = buttons.findIndex(button => button === document.activeElement);
    if (index < 0) return;
    const targetIndex = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
      : Math.max(0, Math.min(buttons.length - 1, index + (event.key === "ArrowLeft" ? -1 : 1)));
    const target = buttons[targetIndex];
    if (target === undefined) return;
    event.preventDefault();
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
  return shell;
}
