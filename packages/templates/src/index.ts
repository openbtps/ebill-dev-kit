// The template format: eBill's one template format. Its JSON's schema and static checks, eBill's fact catalogue per
// kind, and the engine that compiles a template and a document into a BoundView. The sample and stress documents are
// `./samples`.
export { fontDataSchema, imageDataSchema, type FontData, type ImageData } from "./carried.ts";
export { checkTemplate, parseTemplate, templateOf } from "./checks.ts";
export { FACTS, FACT_NAMES, KINDS, LISTS, LIST_NAMES, SLOTS, SLOT_NAMES, isFactName, isListName, requiredOf } from "./facts.ts";
export type { FactDef, FactName, FactValue, Kind, ListDef, ListName, SlotName } from "./facts.ts";
export type { TemplateCheck, TemplateFailure } from "./failures.ts";
export { digitProblems, type DigitProblem } from "./font-digits.ts";
export { FONT_CATALOGUE, faceOf, isCatalogueFace, type CatalogueFamily, type Face } from "./fonts.ts";
export { COMPILED, LIMITS, TEMPLATE_FORMAT } from "./limits.ts";
export { COMPONENT_NAMES, isCondition, type ComponentName } from "./node-parts.ts";
export {
  FIELD_FORMATS,
  type FieldNode,
  type FrameNode,
  type ImageNode,
  type Node,
  type RepeatNode,
  type ShapeNode,
  type SlotNode,
  type TextNode,
} from "./nodes.ts";
export type { Paint, TextColour } from "./paint.ts";
export { PAGE_SIZES, REQUIRED_COLOURS, REQUIRED_STYLES, templateSchema, type FontSet, type Template, type Theme } from "./schema.ts";
export { wordsProblems } from "./words.ts";
export { NO_CHOICE, choiceFor, colourOf, customised, editableColours, fontSetsOf, type Choice, type EditableColour } from "./customise.ts";
export { colourNotes, type ColourNote, type ColourUse, type Reading } from "./colour-notes.ts";
export { compileTemplate, compileView, type Compiled, type CompileResult, type CompileStats } from "./engine/compile.ts";
export type { CompileCheck, CompileFailure } from "./engine/failures.ts";
export type { CompileInput } from "./engine/values.ts";
export { inputOfWire, type WireParties } from "./engine/wire-input.ts";
export type { SampleLogo } from "./samples/types.ts";
