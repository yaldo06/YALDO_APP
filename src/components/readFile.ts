// Lit le texte d'un fichier joint (la bibliothèque PDF ne se charge qu'au besoin)
// Dernière photo jointe, réduite avant l'envoi
let photo: { name: string; data: string } | null = null;

export function photoFor(message: string): string | undefined {
  return photo && message.includes(`[Fichier joint : ${photo.name}]`) ? photo.data : undefined;
}

async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.8);
}

export async function readFile(file: File): Promise<string> {
  if (/\.(jpe?g|png|webp)$/i.test(file.name)) {
    photo = { name: file.name, data: await shrink(file) };
    return '';
  }
  if (/\.(txt|csv|md|json)$/i.test(file.name)) return file.text();
  if (!/\.pdf$/i.test(file.name)) {
    throw new Error('YALDO lit les photos et les fichiers .pdf, .txt, .csv, .md et .json.');
  }
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  let text = '';
  for (let n = 1; n <= pdf.numPages && text.length <= 8000; n++) {
    const content = await (await pdf.getPage(n)).getTextContent();
    text += content.items.map((item) => ('str' in item ? item.str : '')).join(' ') + '\n';
  }
  if (!text.trim()) throw new Error('Ce PDF ne contient pas de texte lisible (document scanné ?).');
  return text;
}
