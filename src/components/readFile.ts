// Lit le texte d'un fichier joint (la bibliothèque PDF ne se charge qu'au besoin)
export async function readFile(file: File): Promise<string> {
  if (/\.(txt|csv|md|json)$/i.test(file.name)) return file.text();
  if (!/\.pdf$/i.test(file.name)) {
    throw new Error('YALDO lit les fichiers .pdf, .txt, .csv, .md et .json.');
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
