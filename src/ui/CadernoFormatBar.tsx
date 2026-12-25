import { useEffect, useState, type RefObject } from "react";
import { EMPTY_TABLE_MD, markdownToHtml, type CadernoFormatKind } from "../domain/cadernoFormat";
import { applyHeadingFormat, applyListFormat, liftBlocks } from "./cadernoEditorDom";

type Pos = { top: number; left: number };

function selectionInside(el: HTMLElement) {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return false;
  const node = sel.anchorNode;
  if (!node || !el.contains(node)) return false;
  return !sel.isCollapsed;
}

function caretInside(el: HTMLElement) {
  const sel = window.getSelection();
  const node = sel?.anchorNode;
  return Boolean(node && el.contains(node));
}

function caretInTable(el: HTMLElement) {
  const sel = window.getSelection();
  const node = sel?.anchorNode;
  const host = node instanceof Element ? node : node?.parentElement;
  return Boolean(host && el.contains(host) && host.closest("table"));
}

export function CadernoFormatBar({
  editorRef,
  onApplied,
  onDeleteTable,
}: {
  editorRef: RefObject<HTMLDivElement | null>;
  onApplied: () => void;
  onDeleteTable?: () => void;
}) {
  const [pos, setPos] = useState<Pos | null>(null);

  useEffect(() => {
    function hide() {
      setPos(null);
    }

    function onMouseUp(e: MouseEvent) {
      const el = editorRef.current;
      if (!el) return;
      if (e.target instanceof Element && e.target.closest(".caderno-format-bar")) return;
      if (e.target instanceof Node && (el === e.target || el.contains(e.target))) {
        requestAnimationFrame(() => {
          if (!selectionInside(el) && !caretInside(el) && !caretInTable(el)) {
            hide();
            return;
          }
          setPos({
            top: Math.max(8, e.clientY - 46),
            left: Math.min(window.innerWidth - 320, Math.max(8, e.clientX - 120)),
          });
        });
        return;
      }
      hide();
    }

    function onKeyUp() {
      const el = editorRef.current;
      if (!el || (!selectionInside(el) && !caretInside(el) && !caretInTable(el))) hide();
    }

    document.addEventListener("mouseup", onMouseUp);
    document.addEventListener("keyup", onKeyUp);
    document.addEventListener("scroll", hide, true);
    return () => {
      document.removeEventListener("mouseup", onMouseUp);
      document.removeEventListener("keyup", onKeyUp);
      document.removeEventListener("scroll", hide, true);
    };
  }, [editorRef]);

  if (!pos) return null;

  function run(kind: CadernoFormatKind) {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    if (kind === "bold") document.execCommand("bold");
    else if (kind === "italic") document.execCommand("italic");
    else if (kind === "heading") applyHeadingFormat(el);
    else if (kind === "list") applyListFormat(el, "ul");
    else if (kind === "olist") applyListFormat(el, "ol");
    else if (kind === "alist") applyListFormat(el, "al");
    else if (kind === "table") {
      const html = markdownToHtml(EMPTY_TABLE_MD);
      const sel = window.getSelection();
      const node = sel?.anchorNode;
      const host = node instanceof Element ? node : node?.parentElement;
      const list = host?.closest("ul,ol");
      const heading = host?.closest("h2");
      if (list && el.contains(list)) list.insertAdjacentHTML("afterend", html);
      else if (heading && el.contains(heading)) heading.insertAdjacentHTML("afterend", html);
      else document.execCommand("insertHTML", false, html);
    }
    liftBlocks(el);
    onApplied();
  }

  return (
    <div
      className="caderno-format-bar"
      style={{ top: pos.top, left: pos.left }}
      role="toolbar"
      aria-label="Formatação da nota"
      onMouseDown={(e) => e.preventDefault()}
    >
      <button type="button" onClick={() => run("bold")} title="Negrito">
        <strong>N</strong>
      </button>
      <button type="button" onClick={() => run("italic")} title="Itálico">
        <em>I</em>
      </button>
      <button type="button" onClick={() => run("heading")} title="Título">
        T
      </button>
      <button type="button" onClick={() => run("list")} title="Lista">
        ·
      </button>
      <button type="button" onClick={() => run("olist")} title="Lista numerada">
        1.
      </button>
      <button type="button" onClick={() => run("alist")} title="Lista com letras">
        a.
      </button>
      <button type="button" onClick={() => run("table")} title="Tabela">
        ▦
      </button>
      {editorRef.current && caretInTable(editorRef.current) ? (
        <button
          type="button"
          onClick={() => onDeleteTable?.()}
          title="Apagar tabela"
        >
          Apagar tabela
        </button>
      ) : null}
    </div>
  );
}