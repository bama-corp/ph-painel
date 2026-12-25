function hostFromSelection(): HTMLElement | null {
  const sel = window.getSelection();
  const node = sel?.anchorNode;
  const el = node instanceof Element ? node : node?.parentElement;
  return el instanceof HTMLElement ? el : null;
}

function leftoverEmpty(el: HTMLElement) {
  return !(el.textContent ?? "").replace(/\u00a0/g, " ").trim() && !el.querySelector("ul,ol,table,img,h2,li");
}

function unwrapAfter(block: Element) {
  const wrap = block.parentElement;
  if (!wrap) return false;
  wrap.after(block);
  if (wrap instanceof HTMLElement && leftoverEmpty(wrap)) wrap.remove();
  return true;
}

function splitListAround(li: HTMLElement, replacement: HTMLElement) {
  const list = li.parentElement;
  if (!list) {
    li.replaceWith(replacement);
    return;
  }
  const after: Element[] = [];
  let next = li.nextElementSibling;
  while (next) {
    after.push(next);
    next = next.nextElementSibling;
  }
  list.after(replacement);
  if (after.length) {
    const rest = list.cloneNode(false) as HTMLElement;
    after.forEach((item) => rest.append(item));
    replacement.after(rest);
  }
  li.remove();
  if (!list.querySelector("li")) list.remove();
}

export function convertList(list: HTMLElement, kind: "ul" | "ol" | "al") {
  const next = document.createElement(kind === "ul" ? "ul" : "ol");
  if (kind === "al") next.setAttribute("type", "a");
  while (list.firstChild) next.append(list.firstChild);
  list.replaceWith(next);
  return next;
}

export function applyListFormat(editor: HTMLElement, kind: "ul" | "ol" | "al") {
  const host = hostFromSelection();
  const list = host?.closest("ul,ol");
  if (list && editor.contains(list) && list instanceof HTMLElement) {
    convertList(list, kind);
    return;
  }
  if (kind === "ul") document.execCommand("insertUnorderedList");
  else {
    document.execCommand("insertOrderedList");
    const again = hostFromSelection()?.closest("ol");
    if (again) {
      if (kind === "al") again.setAttribute("type", "a");
      else again.removeAttribute("type");
    }
  }
}

export function applyHeadingFormat(editor: HTMLElement) {
  const host = hostFromSelection();
  const li = host?.closest("li");
  if (li && editor.contains(li)) {
    const h2 = document.createElement("h2");
    while (li.firstChild) h2.append(li.firstChild);
    if (!h2.textContent?.trim() && !h2.querySelector("img")) h2.append(document.createElement("br"));
    splitListAround(li, h2);
    const range = document.createRange();
    range.selectNodeContents(h2);
    range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    return;
  }
  const heading = host?.closest("h2");
  if (heading && editor.contains(heading)) return;
  document.execCommand("formatBlock", false, "h2");
}

export function liftBlocks(editor: HTMLElement) {
  let moved = true;
  while (moved) {
    moved = false;
    editor.querySelectorAll("p > ul, p > ol, p > table, p > h2, p > p, h2 > ul, h2 > ol, h2 > table, h2 > p").forEach((block) => {
      if (unwrapAfter(block)) moved = true;
    });
    editor.querySelectorAll("li > table").forEach((table) => {
      const li = table.parentElement;
      const list = li?.parentElement;
      if (!list) return;
      list.after(table);
      if (li instanceof HTMLElement && leftoverEmpty(li)) li.remove();
      if (!list.querySelector("li")) list.remove();
      moved = true;
    });
    editor.querySelectorAll("li > h2").forEach((heading) => {
      const li = heading.parentElement;
      if (!(li instanceof HTMLElement) || !(heading instanceof HTMLElement)) return;
      splitListAround(li, heading);
      moved = true;
    });
    editor.querySelectorAll("h2 > ol, h2 > ul").forEach((list) => {
      if (unwrapAfter(list)) moved = true;
    });
  }
}
