// Plain helpers for the Suppliers Hub pages (kept out of ui.tsx so fast refresh works).

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/** Parse a number input, or null when blank/invalid. */
export const num = (v: string): number | null => (v.trim() === "" || !Number.isFinite(Number(v)) ? null : Number(v));

export const when = (d: Date | string) => new Date(d).toLocaleString("en-ZM", { timeZone: "Africa/Lusaka", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const day = (d: Date | string) => new Date(d).toLocaleDateString("en-ZM", { timeZone: "Africa/Lusaka", day: "numeric", month: "short", year: "numeric" });

/** Shrink a photo in the browser before upload (low-bandwidth friendly). */
export function shrinkImage(file: File, max = 1400, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => reject(new Error("That file isn't an image we can read"));
    img.src = URL.createObjectURL(file);
  });
}

export const readAsDataUrl = (file: Blob) => new Promise<string>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(r.error); r.readAsDataURL(file); });
