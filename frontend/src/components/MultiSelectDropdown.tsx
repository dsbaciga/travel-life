import { useState, useRef, useEffect, useCallback, useId } from 'react';
import { ChevronDownIcon } from './icons';
import Icon from './ui/Icon';

export interface MultiSelectOption {
  value: string;
  label: string;
  emoji?: string;
}

interface MultiSelectDropdownProps {
  options: MultiSelectOption[];
  selected: string[];
  onChange: (selected: string[]) => void;
  placeholder: string;
  className?: string;
}

const PANEL_MIN_WIDTH = 220;
const PANEL_MARGIN = 16;

export default function MultiSelectDropdown({
  options,
  selected,
  onChange,
  placeholder,
  className = '',
}: MultiSelectDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const [alignRight, setAlignRight] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const instanceId = useId();
  const dropdownId = `multiselect-${instanceId}`;

  // Close on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  // Focus the first option when dropdown opens
  useEffect(() => {
    if (isOpen) {
      setFocusedIndex(0);
    } else {
      setFocusedIndex(-1);
    }
  }, [isOpen]);

  // Scroll focused option into view
  useEffect(() => {
    if (isOpen && focusedIndex >= 0 && optionRefs.current[focusedIndex]) {
      optionRefs.current[focusedIndex]?.scrollIntoView({ block: 'nearest' });
    }
  }, [isOpen, focusedIndex]);

  const toggleOption = useCallback((value: string) => {
    if (selected.includes(value)) {
      onChange(selected.filter((v) => v !== value));
    } else {
      onChange([...selected, value]);
    }
  }, [selected, onChange]);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (!isOpen) {
        if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          setIsOpen(true);
        }
        return;
      }

      switch (event.key) {
        case 'Escape':
          event.preventDefault();
          setIsOpen(false);
          triggerRef.current?.focus();
          break;
        case 'Tab':
          // Close dropdown on Tab so focus moves naturally to the next element
          setIsOpen(false);
          break;
        case 'ArrowDown':
          event.preventDefault();
          setFocusedIndex((prev) => Math.min(prev + 1, options.length - 1));
          break;
        case 'ArrowUp':
          event.preventDefault();
          setFocusedIndex((prev) => Math.max(prev - 1, 0));
          break;
        case 'Home':
          event.preventDefault();
          setFocusedIndex(0);
          break;
        case 'End':
          event.preventDefault();
          setFocusedIndex(options.length - 1);
          break;
        case 'Enter':
        case ' ':
          event.preventDefault();
          if (focusedIndex >= 0 && focusedIndex < options.length) {
            toggleOption(options[focusedIndex].value);
          }
          break;
      }
    },
    [isOpen, focusedIndex, options, toggleOption]
  );

  // The panel is at least PANEL_MIN_WIDTH wide and anchored to the button's left
  // edge; when that would run past the viewport it anchors to the right edge instead.
  const toggleOpen = () => {
    if (!isOpen && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const overflowsRight = rect.left + PANEL_MIN_WIDTH > window.innerWidth - PANEL_MARGIN;
      setAlignRight(overflowsRight && rect.right - PANEL_MIN_WIDTH >= PANEL_MARGIN);
    }
    setIsOpen(!isOpen);
  };

  const clearAll = () => {
    onChange([]);
  };

  const selectAll = () => {
    onChange(options.map((o) => o.value));
  };

  const getButtonLabel = () => {
    if (selected.length === 0) return placeholder;
    if (selected.length === 1) {
      const opt = options.find((o) => o.value === selected[0]);
      if (opt) {
        return opt.emoji ? `${opt.emoji} ${opt.label}` : opt.label;
      }
      return selected[0];
    }
    return `${selected.length} selected`;
  };

  const activeDescendant = isOpen && focusedIndex >= 0
    ? `${dropdownId}-option-${focusedIndex}`
    : undefined;

  return (
    <div ref={containerRef} role="presentation" className={`relative ${className}`} onKeyDown={handleKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        onClick={toggleOpen}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? dropdownId : undefined}
        aria-activedescendant={activeDescendant}
        className={`flex min-h-[42px] items-center gap-2 px-3.5 py-2 rounded-lg border text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-primary-500/50 dark:focus-visible:ring-gold/50 focus-visible:outline-none ${
          selected.length > 0
            ? 'border-primary-500/50 bg-primary-50 text-primary-700 dark:border-gold/40 dark:bg-gold/15 dark:text-gold'
            : 'border-primary-500/20 bg-white text-charcoal hover:border-primary-300 dark:border-navy-600 dark:bg-navy-900 dark:text-warm-gray dark:hover:border-dusk-500'
        }`}
      >
        <span className="truncate">{getButtonLabel()}</span>
        <ChevronDownIcon
          className={`w-4 h-4 flex-shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {isOpen && (
        <div className={`absolute z-50 mt-1 min-w-[220px] max-w-[calc(100vw-2rem)] ${alignRight ? 'right-0' : 'left-0'} max-h-72 overflow-auto rounded-lg bg-white dark:bg-navy-800 border border-gray-200 dark:border-navy-600 shadow-lg animate-fade-in`}>
          {/* Select All / Clear - outside role="listbox" for ARIA compliance */}
          <div className="flex items-center justify-between px-3 py-2 border-b border-gray-100 dark:border-navy-700 text-xs">
            <button
              type="button"
              onClick={selectAll}
              tabIndex={-1}
              aria-label="Select all options"
              className="text-primary-600 dark:text-gold hover:underline font-medium focus-visible:ring-2 focus-visible:ring-primary-500/50 dark:focus-visible:ring-gold/50 focus-visible:outline-none rounded"
            >
              Select all
            </button>
            {selected.length > 0 && (
              <button
                type="button"
                onClick={clearAll}
                tabIndex={-1}
                aria-label="Clear all selections"
                className="text-slate dark:text-warm-gray hover:underline focus-visible:ring-2 focus-visible:ring-primary-500/50 dark:focus-visible:ring-gold/50 focus-visible:outline-none rounded"
              >
                Clear
              </button>
            )}
          </div>

          {/* Options listbox */}
          <div
            id={dropdownId}
            role="listbox"
            aria-multiselectable="true"
            aria-label={placeholder}
          >
            {options.map((option, index) => {
              const isSelected = selected.includes(option.value);
              const isFocused = focusedIndex === index;
              return (
                <button
                  key={option.value}
                  id={`${dropdownId}-option-${index}`}
                  ref={(el) => { optionRefs.current[index] = el; }}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  tabIndex={-1}
                  onClick={() => toggleOption(option.value)}
                  onMouseEnter={() => setFocusedIndex(index)}
                  className={`flex items-center gap-2 w-full px-3 py-2 text-sm text-left transition-colors focus-visible:outline-none ${
                    isFocused
                      ? 'bg-primary-50 dark:bg-navy-700'
                      : ''
                  } ${
                    isSelected
                      ? 'text-charcoal dark:text-warm-gray'
                      : 'text-slate dark:text-warm-gray'
                  } ${
                    !isFocused && !isSelected ? 'hover:bg-gray-50 dark:hover:bg-navy-700' : ''
                  }`}
                >
                  <span
                    className={`flex items-center justify-center w-4 h-4 rounded border flex-shrink-0 ${
                      isSelected
                        ? 'bg-primary-600 dark:bg-gold border-primary-600 dark:border-gold'
                        : 'border-gray-300 dark:border-navy-600'
                    }`}
                  >
                    {isSelected && (
                      <Icon name="check" size={12} className="text-white dark:text-navy-900" />
                    )}
                  </span>
                  {option.emoji && <span>{option.emoji}</span>}
                  <span className="truncate">{option.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
