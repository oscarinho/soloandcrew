import { BlockNoteSchema, defaultBlockSpecs } from "@blocknote/core";

const {
  bulletListItem, checkListItem, codeBlock, divider, heading, numberedListItem, paragraph, quote, table, toggleListItem,
} = defaultBlockSpecs;

export const documentSchema = BlockNoteSchema.create({
  blockSpecs: { bulletListItem, checkListItem, codeBlock, divider, heading, numberedListItem, paragraph, quote, table, toggleListItem },
});

export type DocumentBlock = typeof documentSchema.PartialBlock;
