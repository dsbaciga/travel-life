import { useEffect, useMemo, useRef } from 'react';
import { Toaster, ToastBar, toast, useToaster, useToasterStore } from 'react-hot-toast';
import type { ToasterProps } from 'react-hot-toast';
import { useIsDarkMode } from '../store/themeStore';

/**
 * The app's single Toaster.
 *
 * react-hot-toast pauses every toast timer on `mouseenter` of its container and
 * resumes on `mouseleave`. A tap on a phone fires an emulated `mouseenter` with no
 * reliable `mouseleave`, so the pause never ended: the tapped toast stayed up, and
 * every toast after it piled up under it for good. Hover-to-pause only makes sense
 * for a mouse, so a pause that started from touch or pen is ended straight away.
 *
 * Tapping or clicking a toast also dismisses it.
 */
export default function AppToaster(props: ToasterProps) {
  const isDarkMode = useIsDarkMode();

  const mergedToastOptions = useMemo<ToasterProps['toastOptions']>(
    () => ({
      ...props.toastOptions,
      style: {
        background: isDarkMode ? '#242830' : '#ffffff',
        color: isDarkMode ? '#e3e5ea' : '#1e293b',
        border: isDarkMode ? '1px solid #3b404b' : '1px solid rgba(30, 41, 59, 0.12)',
        borderRadius: '0.75rem',
        boxShadow: isDarkMode
          ? '0 10px 25px -5px rgba(0, 0, 0, 0.45)'
          : '0 10px 25px -5px rgba(30, 41, 59, 0.12)',
        fontFamily: 'Manrope, sans-serif',
        fontSize: '0.875rem',
        fontWeight: 500,
        padding: '0.75rem 1rem',
        ...props.toastOptions?.style,
      },
      success: {
        ...props.toastOptions?.success,
        iconTheme: {
          primary: isDarkMode ? '#fbbf24' : '#b45309',
          secondary: isDarkMode ? '#151820' : '#ffffff',
          ...props.toastOptions?.success?.iconTheme,
        },
      },
      error: {
        ...props.toastOptions?.error,
        iconTheme: {
          primary: isDarkMode ? '#f87171' : '#dc2626',
          secondary: isDarkMode ? '#151820' : '#ffffff',
          ...props.toastOptions?.error?.iconTheme,
        },
      },
      loading: {
        ...props.toastOptions?.loading,
        iconTheme: {
          primary: isDarkMode ? '#fbbf24' : '#b45309',
          secondary: isDarkMode ? '#3b404b' : '#e5e7eb',
          ...props.toastOptions?.loading?.iconTheme,
        },
      },
    }),
    [isDarkMode, props.toastOptions]
  );

  const { handlers } = useToaster(mergedToastOptions);
  const { pausedAt } = useToasterStore();
  const lastPointerType = useRef<string>('mouse');

  useEffect(() => {
    const onPointer = (event: PointerEvent) => {
      lastPointerType.current = event.pointerType || 'mouse';
    };
    window.addEventListener('pointerdown', onPointer, { capture: true, passive: true });
    return () => window.removeEventListener('pointerdown', onPointer, { capture: true });
  }, []);

  useEffect(() => {
    if (pausedAt !== undefined && lastPointerType.current !== 'mouse') {
      handlers.endPause();
    }
  }, [pausedAt, handlers]);

  return (
    <Toaster {...props} toastOptions={mergedToastOptions}>
      {(t) => (
        <div role="presentation" className="cursor-pointer" onClick={() => toast.dismiss(t.id)}>
          <ToastBar toast={t} />
        </div>
      )}
    </Toaster>
  );
}
