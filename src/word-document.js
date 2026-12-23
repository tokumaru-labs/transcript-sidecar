import { buildReadableTranscript } from './text.js';
import { zipParts } from './zip.js';
const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const contentTypes = declaration + `
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;
const relationships = declaration + `
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

function xml(text) {
  return text.replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function paragraph(text, size, color, heading = false) {
  return `<w:p><w:pPr>${heading ? '<w:keepNext/>' : ''}
    <w:spacing w:after="180" w:line="370" w:lineRule="auto"/></w:pPr>
    <w:r><w:rPr><w:rFonts w:ascii="Calibri" w:eastAsia="Yu Gothic" w:hAnsi="Calibri"/>
    ${heading ? '<w:b/>' : ''}<w:color w:val="${color}"/><w:sz w:val="${size}"/></w:rPr>
    <w:t xml:space="preserve">${xml(text)}</w:t></w:r></w:p>`;
}

export function createWordDocument(input) {
  const { title, url, trackLabel, cues } = input;
  const paragraphs = buildReadableTranscript(cues).split(/\n\n+/);
  const doc = declaration + `
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
 <w:body>
  ${paragraph('TRANSCRIPT SIDECAR', 18, 'B21C43', true)}
  ${paragraph(title, 34, '192238', true)}
  ${url ? paragraph(url, 19, '345790') : ''}
  ${trackLabel ? paragraph(trackLabel, 19, '516077') : ''}
  ${paragraphs.map(text => paragraph(text, 22, '20283A')).join('')}
  <w:sectPr><w:pgSz w:w="11906" w:h="16838"/>
   <w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/>
  </w:sectPr>
 </w:body>
</w:document>`;
  return zipParts([
    ['[Content_Types].xml', contentTypes],
    ['_rels/.rels', relationships],
    ['word/document.xml', doc]
  ], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
}
