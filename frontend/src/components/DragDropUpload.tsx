/**
 * DragDropUpload Component
 *
 * Provides drag-and-drop file upload functionality with visual feedback.
 * Can be used as a dropzone or as a full-page overlay.
 *
 * Features:
 * - Drag and drop files to upload
 * - Visual feedback during drag operations
 * - File type validation
 * - Multiple file upload support
 * - Click to browse fallback
 * - Dark mode support
 *
 * @example
 * ```tsx
 * <DragDropUpload
 *   onFilesSelected={(files) => handleUpload(files)}
 *   accept="image/*"
 *   multiple
 * />
 * ```
 */

import { useRef, useState, type DragEvent } from "react";
import Icon from "./ui/Icon";

interface DragDropUploadProps {
  /** Callback when files are selected */
  onFilesSelected: (files: File[]) => void;
  /** Accepted file types (e.g., "image/*", ".jpg,.png") */
  accept?: string;
  /** Allow multiple files */
  multiple?: boolean;
  /** Maximum file size in bytes */
  maxSize?: number;
  /** Custom className for the dropzone */
  className?: string;
  /** Show as overlay (covers entire viewport) */
  overlay?: boolean;
  /** Disabled state */
  disabled?: boolean;
  /** Custom text to display */
  text?: string;
  /** Custom subtext */
  subtext?: string;
}

export default function DragDropUpload({
  onFilesSelected,
  accept = "image/*",
  multiple = true,
  maxSize,
  className = "",
  overlay = false,
  disabled = false,
  text = "Drag and drop files here",
  subtext = "or click to browse",
}: DragDropUploadProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragCounterRef = useRef(0);

  const validateFiles = (files: FileList | File[]): File[] | null => {
    const fileArray = Array.from(files);

    // Check file size
    if (maxSize) {
      const oversizedFile = fileArray.find((file) => file.size > maxSize);
      if (oversizedFile) {
        setError(
          `File "${oversizedFile.name}" is too large. Max size: ${(
            maxSize /
            1024 /
            1024
          ).toFixed(1)}MB`
        );
        return null;
      }
    }

    // Check file type
    if (accept && accept !== "*") {
      const acceptTypes = accept.split(",").map((t) => t.trim().toLowerCase());
      const invalidFile = fileArray.find((file) => {
        const fileName = file.name.toLowerCase();
        const fileType = file.type.toLowerCase();

        return !acceptTypes.some((acceptType) => {
          if (acceptType.startsWith(".")) {
            // Extension check
            return fileName.endsWith(acceptType);
          } else if (acceptType.includes("*")) {
            // MIME type wildcard check (e.g., "image/*")
            const baseType = acceptType.split("/")[0];
            return fileType.startsWith(baseType);
          } else {
            // Exact MIME type check
            return fileType === acceptType;
          }
        });
      });

      if (invalidFile) {
        setError(
          `File "${invalidFile.name}" is not an accepted type. Accepted: ${accept}`
        );
        return null;
      }
    }

    setError(null);
    return fileArray;
  };

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();

    if (disabled) return;

    dragCounterRef.current++;
    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();

    if (disabled) return;

    dragCounterRef.current--;
    if (dragCounterRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();

    if (disabled) return;

    setIsDragging(false);
    dragCounterRef.current = 0;

    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      const validatedFiles = validateFiles(files);
      if (validatedFiles) {
        onFilesSelected(validatedFiles);
      }
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      const validatedFiles = validateFiles(files);
      if (validatedFiles) {
        onFilesSelected(validatedFiles);
      }
    }

    // Reset input so same file can be selected again
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleClick = () => {
    if (!disabled) {
      fileInputRef.current?.click();
    }
  };

  if (overlay) {
    // Mounted by a page-level drag listener, so it shows straight away; it does
    // not wait for its own dragenter (the pointer is already over the page).
    return (
      <div
        className="fixed inset-0 z-[200] flex items-center justify-center bg-navy-950/75 backdrop-blur-sm animate-fade-in"
        // No stopPropagation here: the page-level drag listener (which mounted this
        // overlay) must still see enter, leave and drop to keep its count right.
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (disabled) return;
          const files = e.dataTransfer.files;
          if (files && files.length > 0) {
            const validatedFiles = validateFiles(files);
            if (validatedFiles) onFilesSelected(validatedFiles);
          }
        }}
        role="presentation"
      >
        <div className="panel mx-4 max-w-md border-primary-500/60 p-8 text-center dark:border-gold/50">
          <div className="mb-3 flex justify-center text-primary-700 dark:text-gold">
            <Icon name="cloudUpload" size={40} />
          </div>
          <h2 className="font-display text-xl font-semibold text-charcoal dark:text-white">
            Drop to add photos
          </h2>
          <p className="mt-1 text-sm text-slate dark:text-dusk-300">
            Release to add them to this trip.
          </p>
          {error && (
            <p className="mt-3 text-sm text-red-700 dark:text-red-300" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>
    );
  }

  // Regular dropzone mode
  return (
    <div className={className}>
      <input
        ref={fileInputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        onChange={handleFileInputChange}
        className="hidden"
        disabled={disabled}
        aria-label="Upload files"
      />

      <div
        role="button"
        tabIndex={0}
        onClick={handleClick}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleClick(); } }}
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        className={`focus-ring relative cursor-pointer rounded-xl border border-dashed p-6 text-center transition-colors ${
          isDragging
            ? "border-primary-500 bg-primary-50 dark:border-gold/60 dark:bg-gold/10"
            : "border-gray-300 bg-cream hover:border-primary-400 dark:border-dusk-600 dark:bg-navy-900 dark:hover:border-gold/50"
        } ${disabled ? "cursor-not-allowed opacity-50" : ""}`}
      >
        {isDragging ? (
          <div>
            <div className="mb-2 flex justify-center text-primary-700 dark:text-gold"><Icon name="cloudUpload" size={32} /></div>
            <p className="text-sm font-semibold text-primary-700 dark:text-gold">
              Drop files here
            </p>
          </div>
        ) : (
          <>
            <div className="mb-2 flex justify-center text-primary-700 dark:text-gold"><Icon name="cloudUpload" size={32} /></div>
            <p className="text-sm font-semibold text-charcoal dark:text-warm-gray">
              {text}
            </p>
            <p className="mt-0.5 text-xs text-slate dark:text-dusk-300">
              {subtext}
            </p>
            {maxSize && (
              <p className="mt-1 text-xs tabular-nums text-slate dark:text-dusk-300">
                Max file size: {(maxSize / 1024 / 1024).toFixed(1)}MB
              </p>
            )}
          </>
        )}

        {error && (
          <p className="mt-3 rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
