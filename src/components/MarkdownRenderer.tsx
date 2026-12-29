import React, { useState } from 'react';
import { marked } from 'marked';
import { Check, Copy } from 'lucide-react';

interface MarkdownRendererProps {
  content: string;
  isStreaming?: boolean;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ content, isStreaming }) => {
  // Extract fenced code blocks to render them with interactive copy buttons
  const renderFormattedContent = () => {
    // Basic safety: if content is empty
    if (!content) return null;

    // Split content by code blocks ```lang ... ```
    const codeBlockRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = codeBlockRegex.exec(content)) !== null) {
      const matchIndex = match.index;
      // Text before code block
      if (matchIndex > lastIndex) {
        const textBefore = content.substring(lastIndex, matchIndex);
        const parsedHtml = marked.parse(textBefore, { gfm: true, breaks: true }) as string;
        parts.push(
          <div
            key={`text-${lastIndex}`}
            className="prose-genie leading-relaxed"
            dangerouslySetInnerHTML={{ __html: parsedHtml }}
          />
        );
      }

      const lang = match[1] || 'code';
      const code = match[2];

      parts.push(
        <CodeBlock key={`code-${matchIndex}`} language={lang} code={code} />
      );

      lastIndex = matchIndex + match[0].length;
    }

    // Remaining text after last code block
    if (lastIndex < content.length) {
      const remainingText = content.substring(lastIndex);
      // If we are currently streaming and there is an unclosed code block at the end
      if (isStreaming && remainingText.includes('```')) {
        const openCodeParts = remainingText.split('```');
        const normalText = openCodeParts[0];
        const unclosedCode = openCodeParts.slice(1).join('```');

        if (normalText) {
          const parsedHtml = marked.parse(normalText, { gfm: true, breaks: true }) as string;
          parts.push(
            <div
              key={`text-${lastIndex}`}
              className="prose-genie leading-relaxed"
              dangerouslySetInnerHTML={{ __html: parsedHtml }}
            />
          );
        }

        const firstLineBreak = unclosedCode.indexOf('\n');
        const lang = firstLineBreak !== -1 ? unclosedCode.slice(0, firstLineBreak).trim() : '';
        const streamCode = firstLineBreak !== -1 ? unclosedCode.slice(firstLineBreak + 1) : unclosedCode;

        parts.push(
          <CodeBlock
            key={`stream-code-${lastIndex}`}
            language={lang || 'code'}
            code={streamCode}
            isStreaming
          />
        );
      } else {
        const parsedHtml = marked.parse(remainingText, { gfm: true, breaks: true }) as string;
        parts.push(
          <div
            key={`text-${lastIndex}`}
            className="prose-genie leading-relaxed"
            dangerouslySetInnerHTML={{ __html: parsedHtml }}
          />
        );
      }
    }

    return parts;
  };

  return (
    <div className="relative text-slate-100">
      {renderFormattedContent()}
      {isStreaming && <span className="streaming-cursor" title="Genie is typing..." />}
    </div>
  );
};

interface CodeBlockProps {
  language: string;
  code: string;
  isStreaming?: boolean;
}

const CodeBlock: React.FC<CodeBlockProps> = ({ language, code, isStreaming }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy code:', err);
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-[#FBCFE8]/22 bg-[#140E11] shadow-lg">
      <div className="flex items-center justify-between border-b border-[#FBCFE8]/15 bg-[#21181C]/70 px-4 py-2 text-xs">
        <div className="flex items-center gap-2 font-mono text-pink-200 uppercase tracking-wider font-semibold">
          <span className="h-2 w-2 rounded-full bg-gradient-to-r from-[#FF6B6B] to-[#F472B6]" />
          {language}
        </div>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-slate-300 hover:bg-[#FBCFE8]/10 hover:text-white transition-colors"
          title="Copy code to clipboard"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-pink-200" />
              <span className="text-pink-200 font-medium">Copied!</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <div className="overflow-x-auto p-4 font-mono text-sm leading-relaxed text-slate-200">
        <pre className="!bg-transparent !border-0 !p-0 !m-0">
          <code>{code}</code>
        </pre>
      </div>
    </div>
  );
};
