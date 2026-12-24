import { useEffect, useRef, type KeyboardEvent, type MutableRefObject } from "react";
import { htmlToMarkdown, markdownToHtml } from "../domain/cadernoFormat";
import { CadernoFormatBar } from "./CadernoFormatBar";

function closestFromSelection(selector: string): HTMLElement | null {
  const sel = window.getSelection();
  const node = sel?.anchorNode;
  const el = node instanceof Element ? node : node?.parentElement;
  return el?.closest(selector) ?? null;
}

function listItemEmpty(li: HTMLElement) {
  return !(li.textContent ?? "").replace(/\u00a0/g, " ").trim();
}

function exitList(li: HTMLElement) {
  const list = li.parentElement;
  if (!list) return;
  const p = document.createElement("p");
  p.append(document.createElement("br"));
  list.after(p);
  li.remove();
  if (!list.querySelector("li")) list.remove();
  const range = document.createRange();
  range.setStart(p, 0);
  range.collapse(true);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}

function removeClosestTable() {
  const table = closestFromSelection("table");
  if (!table) return false;
  const p = document.createElement("p");
  p.append(document.createElement("br"));
  table.replaceWith(p);
  const range = document.createRange();
  range.setStart(p, 0);
  range.collapse(true);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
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

  function setEl(el: HTMLDivElement | null) {
    innerRef.current = el;
    if (editorRef) editorRef.current = el;
  }

  function emit() {
    const el = innerRef.current;
    if (!el) return;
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
      if (li && listItemEmpty(li)) {
        e.preventDefault();
        exitList(li);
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
          if (first) {
            const range = document.createRange();
            range.setStart(first, 0);
            range.collapse(true);
            const sel = window.getSelection();
            sel?.removeAllRanges();
            sel?.addRange(range);
          }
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