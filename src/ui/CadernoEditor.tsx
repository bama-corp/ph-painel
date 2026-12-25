import { useEffect, useRef, type KeyboardEvent, type MutableRefObject } from "react";
import { htmlToMarkdown, markdownToHtml } from "../domain/cadernoFormat";
import { CadernoFormatBar } from "./CadernoFormatBar";
import { liftBlocks } from "./cadernoEditorDom";

function closestFromSelection(selector: string): HTMLElement | null {
  const sel = window.getSelection();
  const node = sel?.anchorNode;
  const el = node instanceof Element ? node : node?.parentElement;
  return el?.closest(selector) ?? null;
}

function listItemEmpty(li: HTMLElement) {
  return !(li.textContent ?? "").replace(/\u00a0/g, " ").trim();
}

function placeCaret(node: Node, offset = 0) {
  const range = document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}

function exitList(li: HTMLElement) {
  const list = li.parentElement;
  if (!list) return;
  const p = document.createElement("p");
  p.append(document.createElement("br"));
  list.after(p);
  li.remove();
  if (!list.querySelector("li")) list.remove();
  placeCaret(p, 0);
}

function continueList(li: HTMLElement) {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return;
  const range = sel.getRangeAt(0);
  const after = range.cloneRange();
  after.selectNodeContents(li);
  after.setStart(range.endContainer, range.endOffset);
  const frag = after.extractContents();
  const next = document.createElement("li");
  const emptyFrag =
    !(frag.textContent ?? "").replace(/\u00a0/g, " ").trim() && !frag.querySelector("img,table,ul,ol");
  if (emptyFrag) next.append(document.createElement("br"));
  else next.append(frag);
  if (listItemEmpty(li) && !li.querySelector("br")) li.append(document.createElement("br"));
  li.after(next);
  const caretAt = next.firstChild ?? next;
  placeCaret(caretAt, 0);
}

function insertParagraphAfter(block: HTMLElement) {
  const p = document.createElement("p");
  p.append(document.createElement("br"));
  block.after(p);
  placeCaret(p, 0);
}

function removeClosestTable() {
  const table = closestFromSelection("table");
  if (!table) return false;
  const p = document.createElement("p");
  p.append(document.createElement("br"));
  table.replaceWith(p);
  placeCaret(p, 0);
  return true;
}

export function CadernoEditor({
  value,
  onChange,
  placeholder,
  className = "",
  editorRef,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  className?: string;
  editorRef?: MutableRefObject<HTMLDivElement | null>;
}) {
  const innerRef = useRef<HTMLDivElement | null>(null);
  const lastEmitted = useRef(value);
  const hydrated = useRef(false);

  function setEl(el: HTMLDivElement | null) {
    innerRef.current = el;
    if (editorRef) editorRef.current = el;
    if (el && !hydrated.current) {
      hydrated.current = true;
      el.innerHTML = markdownToHtml(value);
      lastEmitted.current = value;
    }
  }

  function emit() {
    const el = innerRef.current;
    if (!el) return;
    liftBlocks(el);
    const md = htmlToMarkdown(el.innerHTML);
    lastEmitted.current = md;
    onChange(md);
  }

  useEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    if (value === lastEmitted.current) return;
    lastEmitted.current = value;
    el.innerHTML = markdownToHtml(value);
  }, [value]);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
      const li = closestFromSelection("li");
      if (li) {
        e.preventDefault();
        if (listItemEmpty(li)) exitList(li);
        else continueList(li);
        liftBlocks(innerRef.current!);
        emit();
        return;
      }
      const heading = closestFromSelection("h2");
      if (heading) {
        e.preventDefault();
        insertParagraphAfter(heading);
        emit();
        return;
      }
      const cell = closestFromSelection("td,th");
      const table = closestFromSelection("table");
      if (cell && table) {
        const rows = [...table.querySelectorAll("tr")];
        const row = cell.parentElement;
        const lastRow = rows[rows.length - 1];
        const cells = row ? [...row.querySelectorAll("th,td")] : [];
        if (row === lastRow && cell === cells[cells.length - 1]) {
          e.preventDefault();
          const next = document.createElement("tr");
          const n = Math.max(cells.length, 1);
          for (let i = 0; i < n; i++) {
            const td = document.createElement("td");
            td.append(document.createElement("br"));
            next.append(td);
          }
          (table.querySelector("tbody") ?? table).append(next);
          const first = next.querySelector("td");
          if (first) placeCaret(first, 0);
          emit();
        }
      }
      return;
    }

    if (e.key === "Backspace" || e.key === "Delete") {
      const table = closestFromSelection("table");
      if (!table) return;
      const cell = closestFromSelection("th,td");
      const cellEmpty = cell ? listItemEmpty(cell) : false;
      const tableEmpty = !(table.textContent ?? "").replace(/\u00a0/g, " ").trim();
      if (tableEmpty || (cellEmpty && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        removeClosestTable();
        emit();
      }
    }
  }

  return (
    <div className={`caderno-editor-wrap ${className}`}>
      <CadernoFormatBar
        editorRef={innerRef}
        onApplied={emit}
        onDeleteTable={() => {
          if (removeClosestTable()) emit();
        }}
      />
      <div
        ref={setEl}
        className="caderno-editor"
        contentEditable
        role="textbox"
        aria-multiline="true"
        aria-label="Texto da nota"
        data-placeholder={placeholder ?? "Escreve."}
        suppressContentEditableWarning
        onInput={emit}
        onKeyDown={onKeyDown}
      />
    </div>
  );
}
