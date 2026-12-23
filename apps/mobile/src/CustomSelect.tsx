"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { CheckIcon, ChevronDownIcon } from "./icons";

export interface CustomSelectOption {
  value: string;
  label: string;
}

export function CustomSelect({
  id,
  value,
  options,
  onChange,
  disabled = false,
  placeholder = "Select an option",
  ariaLabel,
  ariaInvalid,
  className = "",
}: {
  id?: string;
  value: string;
  options: readonly CustomSelectOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  ariaInvalid?: boolean;
  className?: string;
}) {
  const generatedId = useId();
  const triggerId = id ?? `${generatedId}-trigger`;
  const listboxId = `${triggerId}-listbox`;
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const listboxRef = useRef<HTMLDivElement | null>(null);

  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const selected = options.find((option) => option.value === value);

  useEffect(() => {
    if (!open) return;
    function handlePointer(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const option = listboxRef.current?.querySelector<HTMLElement>(
      `[data-index="${activeIndex}"]`,
    );
    option?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  function positionMenu(): CSSProperties {
    const trigger = triggerRef.current;
    if (!trigger || typeof window === "undefined") return {};
    const rect = trigger.getBoundingClientRect();
    const gap = 6;
    const edge = 8;
    const viewportWidth = Math.max(0, window.innerWidth);
    const viewportHeight = Math.max(0, window.innerHeight);
    const spaceBelow = viewportHeight - rect.bottom - gap - edge;
    const spaceAbove = rect.top - gap - edge;
    const desiredMax = Math.min(320, viewportHeight * 0.5);
    const openUp = spaceBelow < Math.min(180, desiredMax) && spaceAbove > spaceBelow;
    const maxHeight = Math.max(
      120,
      Math.min(desiredMax, Math.max(spaceBelow, spaceAbove)),
    );
    const width = Math.min(rect.width, Math.max(120, viewportWidth - edge * 2));
    const left = Math.max(edge, Math.min(rect.left, viewportWidth - width - edge));
    if (openUp) {
      return {
        position: "fixed",
        left,
        width,
        bottom: Math.max(edge, viewportHeight - rect.top + gap),
        maxHeight,
      };
    }
    return {
      position: "fixed",
      left,
      width,
      top: Math.max(edge, rect.bottom + gap),
      maxHeight,
    };
  }

  function openList(startIndex = selectedIndex) {
    if (disabled) return;
    setActiveIndex(startIndex);
    setMenuStyle(positionMenu());
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    function syncPosition() {
      setMenuStyle(positionMenu());
    }
    window.addEventListener("resize", syncPosition);
    window.addEventListener("scroll", syncPosition, { passive: true, capture: true });
    window.visualViewport?.addEventListener("resize", syncPosition);
    window.visualViewport?.addEventListener("scroll", syncPosition);
    return () => {
      window.removeEventListener("resize", syncPosition);
      window.removeEventListener("scroll", syncPosition, { capture: true });
      window.visualViewport?.removeEventListener("resize", syncPosition);
      window.visualViewport?.removeEventListener("scroll", syncPosition);
    };
  }, [open]);

  function choose(index: number) {
    const option = options[index];
    if (!option) return;
    onChange(option.value);
    setOpen(false);
    triggerRef.current?.focus();
  }

  function handleTriggerKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) openList(Math.min(options.length - 1, selectedIndex + 1));
      else setActiveIndex((current) => Math.min(options.length - 1, current + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) openList(Math.max(0, selectedIndex - 1));
      else setActiveIndex((current) => Math.max(0, current - 1));
    } else if (event.key === "Home" && open) {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === "End" && open) {
      event.preventDefault();
      setActiveIndex(options.length - 1);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (open) choose(activeIndex);
      else openList(selectedIndex);
    }
  }

  return (
    <div className={`truestay-select ${className}`} ref={rootRef}>
      <button
        id={triggerId}
        ref={triggerRef}
        type="button"
        className={`truestay-select-trigger ${open ? "is-open" : ""}`}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={open ? `${triggerId}-option-${activeIndex}` : undefined}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid ? true : undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className={selected ? "" : "truestay-select-placeholder"}>
          {selected?.label ?? placeholder}
        </span>
        <ChevronDownIcon className={open ? "is-open" : ""} width={16} height={16} />
      </button>
      {open && (
        <div
          id={listboxId}
          ref={listboxRef}
          className="truestay-select-menu"
          style={menuStyle}
          role="listbox"
          aria-labelledby={triggerId}
          tabIndex={-1}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActiveIndex((current) => Math.min(options.length - 1, current + 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActiveIndex((current) => Math.max(0, current - 1));
            } else if (event.key === "Enter") {
              event.preventDefault();
              choose(activeIndex);
            } else if (event.key === "Tab") {
              setOpen(false);
            }
          }}
        >
          {options.map((option, index) => (
            <button
              key={option.value}
              id={`${triggerId}-option-${index}`}
              type="button"
              role="option"
              data-index={index}
              aria-selected={option.value === value}
              className={`truestay-select-option ${
                option.value === value ? "is-selected" : ""
              } ${index === activeIndex ? "is-active" : ""}`}
              onPointerEnter={() => setActiveIndex(index)}
              onClick={() => choose(index)}
            >
              <span>{option.label}</span>
              {option.value === value && <CheckIcon width={14} height={14} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
