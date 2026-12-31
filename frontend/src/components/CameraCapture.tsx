/**
 * CameraCapture Component
 *
 * Provides camera integration for mobile devices
 * Allows users to capture photos directly from their device camera
 */

import { useRef } from 'react';
import Icon from './ui/Icon';

/**
 * PhotoSourcePicker Component
 *
 * Allows users to choose between camera, gallery, or drag & drop
 */

interface PhotoSourcePickerProps {
  onFilesSelected: (files: File[]) => void;
  multiple?: boolean;
  disabled?: boolean;
}

export function PhotoSourcePicker({
  onFilesSelected,
  multiple = true,
  disabled = false,
}: PhotoSourcePickerProps) {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      onFilesSelected(files);
    }

    // Reset input
    if (e.target) {
      e.target.value = '';
    }
  };

  return (
    <div className="grid grid-cols-2 gap-3">
      {/* Camera Capture */}
      <div>
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          multiple={multiple}
          capture="environment"
          onChange={handleFileSelect}
          className="hidden"
          disabled={disabled}
        />
        <button
          type="button"
          onClick={() => cameraInputRef.current?.click()}
          disabled={disabled}
          className="focus-ring flex h-24 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 bg-cream transition-colors hover:border-primary-400 disabled:cursor-not-allowed disabled:opacity-50 dark:border-dusk-600 dark:bg-navy-900 dark:hover:border-gold/50"
        >
          <Icon name="camera" size={28} className="text-primary-700 dark:text-gold" />
          <span className="text-sm font-semibold text-charcoal dark:text-warm-gray">
            Take photo
          </span>
        </button>
      </div>

      {/* Gallery Selection */}
      <div>
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          multiple={multiple}
          onChange={handleFileSelect}
          className="hidden"
          disabled={disabled}
        />
        <button
          type="button"
          onClick={() => galleryInputRef.current?.click()}
          disabled={disabled}
          className="focus-ring flex h-24 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 bg-cream transition-colors hover:border-primary-400 disabled:cursor-not-allowed disabled:opacity-50 dark:border-dusk-600 dark:bg-navy-900 dark:hover:border-gold/50"
        >
          <Icon name="photo" size={28} className="text-primary-700 dark:text-gold" />
          <span className="text-sm font-semibold text-charcoal dark:text-warm-gray">
            Choose from gallery
          </span>
        </button>
      </div>
    </div>
  );
}
