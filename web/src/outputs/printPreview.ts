// Use only the active client preview. Never clone editor HTML, annotations,
// raw messages, private notes, previous drafts or a recovery file.
export function preparePrint(plainText:string, language:string) {
  const page=document.createElement('article');
  page.className='briefready-print';
  page.lang=language;
  page.dir='auto';
  page.textContent=plainText;
  document.body.append(page);
  document.body.classList.add('briefready-printing');
  return () => {
    document.body.classList.remove('briefready-printing');
    page.remove();
  };
}

export function printPreview(plainText:string, language:string) {
  if(!plainText.trim() || typeof window.print!=='function') return false;
  const clear=preparePrint(plainText,language);
  try {
    window.print();
    return true; // The dialog opened. Printing or sending cannot be inferred.
  } catch {
    return false;
  } finally {
    clear();
  }
}
