// A comment sign inside a CSS string is text: "/*" does not open a comment.
const STRING_OR_COMMENT = /("(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*')|\/\*[\s\S]*?(?:\*\/|$)/g;

export const withoutComments = (css: string): string => css.replace(STRING_OR_COMMENT, (_all, text?: string) => text ?? ' ');
export const withoutStrings = (css: string): string => withoutComments(css).replace(STRING_OR_COMMENT, '""');
