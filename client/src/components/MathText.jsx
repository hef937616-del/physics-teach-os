import React, { useMemo } from 'react';
import katex from 'katex';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderMathToHtml(text) {
  if (!text) return '';
  let s = escapeHtml(text);
  s = s.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex) => {
    const raw = tex.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    return katex.renderToString(raw.trim(), { displayMode: true, throwOnError: false });
  });
  s = s.replace(/\$([^$\n]+?)\$/g, (_, tex) => {
    const raw = tex.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    return katex.renderToString(raw.trim(), { displayMode: false, throwOnError: false });
  });
  s = s.replace(/\n/g, '<br/>');
  return s;
}

export default function MathText({ text, className = '' }) {
  const html = useMemo(() => renderMathToHtml(text), [text]);
  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}
