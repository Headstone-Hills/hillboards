/**
 * Ask for one file. The field has to be part of the page while the picker is open: WebKit (the Mac app and
 * Safari) can otherwise discard it, and the chosen file is silently lost.
 */
let field: HTMLInputElement | null = null;

export function pickFile(accept: string, use: (file: File) => void | Promise<void>): void {
  field?.remove(); // a picker that was cancelled can leave its field behind
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = accept;
  inp.hidden = true;
  inp.addEventListener('change', () => {
    const f = inp.files?.[0];
    inp.remove();
    if (f) void use(f);
  });
  inp.addEventListener('cancel', () => inp.remove());
  document.body.append(inp);
  field = inp;
  inp.click();
}

export const readDataUrl = (file: File): Promise<string> => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(r.result as string);
  r.onerror = () => no(r.error);
  r.readAsDataURL(file);
});
