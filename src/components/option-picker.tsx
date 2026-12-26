"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Search, X } from "lucide-react";
import { usePathname } from "next/navigation";
import "./option-picker.css";

function pickerTarget(target: EventTarget | null) {
  return target instanceof HTMLSelectElement && target.size <= 1 && !target.multiple &&
    !target.matches(":disabled") && target.closest(".workspace-main,.action-sheet-body") &&
    typeof HTMLDialogElement !== "undefined" && typeof HTMLDialogElement.prototype.showModal === "function"
    ? target : null;
}

// Retain the real select as the single source for form data, constraint
// validation, React change handlers, screen readers and the no-JS fallback.
export function OptionPicker() {
  const [field, setField] = useState<HTMLSelectElement | null>(null);
  const path = usePathname();
  useEffect(() => {
    let touch: Touch | undefined;
    function start(event: TouchEvent) {
      touch = pickerTarget(event.target) && event.touches.length === 1 ? event.touches[0] : undefined;
    }
    function end(event: TouchEvent) {
      const target = pickerTarget(event.target);
      if (!touch || !target || !event.cancelable) return;
      const last = event.changedTouches[0];
      const distance = Math.hypot(touch.clientX-last.clientX, touch.clientY-last.clientY);
      touch = undefined;
      if (distance > 9) return;
      event.preventDefault();
      setField(target);
    }
    function choose(event: MouseEvent | KeyboardEvent) {
      const target = pickerTarget(event.target);
      if (!target || event.defaultPrevented) return;
      if (event instanceof KeyboardEvent) {
        if (!["Enter"," ","F4"].includes(event.key) && !(event.altKey && event.key==="ArrowDown")) return;
      } else if (event.button !== 0) return;
      event.preventDefault();
      if (event.type === "mousedown") {
        target.focus({preventScroll:true});
        return;
      }
      setField(target);
    }
    document.addEventListener("touchstart", start, {capture:true, passive:true});
    document.addEventListener("touchend", end, {capture:true, passive:false});
    document.addEventListener("mousedown", choose, true);
    document.addEventListener("click", choose, true);
    document.addEventListener("keydown", choose, true);
    return () => {
      document.removeEventListener("touchstart", start, true);
      document.removeEventListener("touchend", end, true);
      document.removeEventListener("mousedown", choose, true);
      document.removeEventListener("click", choose, true);
      document.removeEventListener("keydown", choose, true);
    };
  }, []);
  return field ? createPortal(<Options key={path} field={field} done={() => setField(null)}/>,document.body) : null;
}

const normalize = (value: string) => value.toLocaleLowerCase("es").normalize("NFD").replace(/[\u0300-\u036f]/g,"");

// A compact native label can coexist with a longer, searchable description.
const optionText = (item: HTMLOptionElement) => item.text || item.label;

function commitOption(field: HTMLSelectElement, item: HTMLOptionElement) {
  if (!field.isConnected || field.matches(":disabled") || item.closest("select") !== field ||
      item.matches(":disabled") || item.index === field.selectedIndex) return;
  field.selectedIndex = item.index;
  field.dispatchEvent(new Event("input",{bubbles:true}));
  field.dispatchEvent(new Event("change",{bubbles:true}));
}

function Options({field, done}: {field: HTMLSelectElement; done: () => void}) {
  const title = useId();
  const list = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const [search, setSearch] = useState("");
  const caption = field.getAttribute("aria-label") || [...(field.labels?.[0]?.childNodes ?? [])]
    .filter(node=>node.nodeType===Node.TEXT_NODE).map(node=>node.textContent).join(" ").trim() || "Elige una opción";
  const items = [...field.options].filter(item=>!item.hidden);
  const words = normalize(search).trim().split(/\s+/);
  const results = items.filter(item=>words.every(word=>normalize(optionText(item)).includes(word)));
  const searchable = items.length > 7 || !!field.name.match(/^(client_id|order_id|material_id)$/) ||
    /pedido|cliente|producto|material/i.test(caption);

  useLayoutEffect(() => {
    const modal = ref.current!;
    modal.showModal();
    const active = modal.querySelector<HTMLButtonElement>('[aria-selected="true"]:enabled');
    (active ?? modal.querySelector<HTMLButtonElement>('[role="option"]:enabled'))?.focus({preventScroll:true});
    active?.scrollIntoView({block:"nearest"});
    return () => {
      // Close before React removes the dialog so keyboard focus can return
      // even if the tap that opened the picker never focused the select.
      modal.close();
      if (field.isConnected && !field.matches(":disabled")) field.focus({preventScroll:true});
    };
  }, [field]);
  useEffect(() => {
    const watch = new MutationObserver(() => {
      if (!field.isConnected || field.matches(":disabled")) done();
    });
    watch.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["disabled"]});
    return () => watch.disconnect();
  }, [field, done]);

  function select(item: HTMLOptionElement) {
    commitOption(field, item);
    done();
  }

  return <dialog ref={ref} className="option-picker" aria-labelledby={title}
    onCancel={event=>{event.preventDefault();done();}}
    onClick={event=>{if (event.target===event.currentTarget) done();}}
    onKeyDown={event=>{
      const choices = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="option"]:enabled')];
      const i = choices.findIndex(item=>item===event.target);
      if (!choices.length || event.nativeEvent.isComposing) return;
      if (event.key==="Enter" && event.target instanceof HTMLInputElement) {
        event.preventDefault(); choices[0].click();
      } else if (event.key==="ArrowDown" || event.key==="ArrowUp" || (i>=0 && ["Home","End"].includes(event.key))) {
        event.preventDefault();
        const next = event.key==="Home" ? 0 : event.key==="End" ? choices.length-1 :
          event.key==="ArrowDown" ? (i+1)%choices.length : i<=0 ? choices.length-1 : i-1;
        choices[next].focus();
      }
    }}>
    <div className="picker-inner">
      <div className="picker-heading">
        <h2 id={title}>{caption}</h2>
        <button type="button" className="icon-button" aria-label="Cerrar opciones" onClick={done}><X size={20}/></button>
      </div>
      {searchable && <label className="picker-search">
        <Search size={18} aria-hidden/>
        <input type="search" aria-label="Buscar en las opciones" autoComplete="off" role="searchbox"
          placeholder="Buscar en la lista" value={search} aria-controls={list}
          onChange={event=>{setSearch(event.target.value);document.getElementById(list)?.scrollTo(0,0);}}/>
      </label>}
      <div role="listbox" id={list} aria-labelledby={title} className="picker-list">
        {results.map(item=>{
          const [name,...extra] = optionText(item).split(" · ");
          return <button type="button" role="option" key={item.index} disabled={item.matches(":disabled")}
            aria-selected={item.selected} onClick={()=>select(item)}>
            <span>{name}{extra.length>0 && <small>{extra.join(" · ")}</small>}</span>
            {item.selected && <Check size={19} aria-hidden/>}
          </button>;
        })}
      </div>
      {!results.length && <p role="status">Sin coincidencias. Prueba con otro nombre.</p>}
    </div>
  </dialog>;
}
