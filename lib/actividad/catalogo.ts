/**
 * Catálogo de tipos de pregunta del publisher.
 *
 * Es copia de lo que devuelve `GET /api/cms/questions-types` (28 tipos,
 * comprobado en EPD en noviembre de 2026). Se fija aquí en lugar de pedirlo en
 * cada extracción porque cambia muy poco y así la conversión es una función
 * pura que se puede testear. Un tipo que no esté en la lista no rompe nada: se
 * muestra con su clave interna y se avisa en el log (ver `vistaGenerica` en
 * `vista.ts`).
 *
 * La clave (`multipleChoice.Single`...) sale de los campos `editorType` y
 * `editorSubtype` del JSON de cada actividad, que coinciden con el `name` del
 * catálogo. Las etiquetas que la plataforma solo tiene en inglés ("Statement",
 * "Word search"...) se traducen.
 */
export interface TipoCatalogo {
  qt: string;
  clave: string;
  etiqueta: string;
  /** false = corrección manual del docente (no hay respuesta correcta fija). */
  autocorregible: boolean;
}

export const CATALOGO_TIPOS: readonly TipoCatalogo[] = [
  { qt: 'QT_1', clave: 'multipleChoice.Single', etiqueta: 'Test con respuesta única', autocorregible: true },
  { qt: 'QT_2', clave: 'multipleChoice.Multiple', etiqueta: 'Test con respuesta múltiple', autocorregible: true },
  { qt: 'QT_3', clave: 'multipleChoice.TrueFalse', etiqueta: 'Verdadero o falso', autocorregible: true },
  { qt: 'QT_4', clave: 'multipleChoice.BlockLetter', etiqueta: 'Selección múltiple numerada', autocorregible: true },
  { qt: 'QT_5', clave: 'choiceMatrix.Table', etiqueta: 'Tabla de selección', autocorregible: true },
  { qt: 'QT_6', clave: 'choiceMatrix.Inline', etiqueta: 'Lista de selección', autocorregible: true },
  { qt: 'QT_7', clave: 'cloze.Text', etiqueta: 'Completar huecos con texto', autocorregible: true },
  { qt: 'QT_8', clave: 'cloze.Association', etiqueta: 'Completar huecos con arrastrar y soltar', autocorregible: true },
  { qt: 'QT_9', clave: 'math.ClozeMath', etiqueta: 'Completar huecos con fórmulas matemáticas', autocorregible: true },
  { qt: 'QT_10', clave: 'labelImage.TextV2', etiqueta: 'Completar imagen con texto', autocorregible: true },
  { qt: 'QT_11', clave: 'labelImage.DropDownV2', etiqueta: 'Completar imagen con desplegable', autocorregible: true },
  { qt: 'QT_12', clave: 'labelImage.DragDropV2', etiqueta: 'Completar imagen con arrastrar y soltar', autocorregible: true },
  { qt: 'QT_13', clave: 'classify.Classification', etiqueta: 'Clasificar', autocorregible: true },
  { qt: 'QT_14', clave: 'classify.MatchList', etiqueta: 'Emparejar', autocorregible: true },
  { qt: 'QT_15', clave: 'classify.OrderList', etiqueta: 'Ordenar', autocorregible: true },
  { qt: 'QT_16', clave: 'classify.LinkingLines', etiqueta: 'Unir', autocorregible: true },
  { qt: 'QT_17', clave: 'essay.ShortText', etiqueta: 'Respuesta abierta simple', autocorregible: true },
  { qt: 'QT_18', clave: 'essay.RichText', etiqueta: 'Respuesta abierta compleja', autocorregible: false },
  { qt: 'QT_19', clave: 'other.UploadFile', etiqueta: 'Subir fichero', autocorregible: false },
  { qt: 'QT_20', clave: 'other.Pencil', etiqueta: 'Pintar', autocorregible: false },
  { qt: 'QT_21', clave: 'other.ClickToFind', etiqueta: 'Selecciona para descubrir', autocorregible: false },
  { qt: 'QT_22', clave: 'other.Statement', etiqueta: 'Enunciado', autocorregible: false },
  { qt: 'QT_23', clave: 'other.AudioRecorder', etiqueta: 'Grabar audio', autocorregible: false },
  { qt: 'QT_24', clave: 'other.WordSearch', etiqueta: 'Sopa de letras', autocorregible: true },
  { qt: 'QT_25', clave: 'other.Crossword', etiqueta: 'Crucigrama', autocorregible: true },
  { qt: 'QT_26', clave: 'other.Clock', etiqueta: 'Reloj', autocorregible: true },
  { qt: 'QT_27', clave: 'math.Counting', etiqueta: 'Contar', autocorregible: true },
  { qt: 'QT_28', clave: 'cloze.DropDown', etiqueta: 'Completar huecos con desplegable', autocorregible: true },
];

const POR_CLAVE = new Map(CATALOGO_TIPOS.map((t) => [t.clave.toLowerCase(), t]));
const POR_QT = new Map(CATALOGO_TIPOS.map((t) => [t.qt, t]));

/**
 * Respaldo por el `type` interno de Lemonade (`mcq`, `clozetext`...), para las
 * actividades antiguas que no traen `editorType`. Solo los inequívocos: `mcq`
 * puede ser cualquiera de los cuatro tests, así que no se adivina.
 */
const POR_TIPO_INTERNO: Record<string, string> = {
  clozetext: 'cloze.Text',
  clozeassociation: 'cloze.Association',
  clozedropdown: 'cloze.DropDown',
  clozeformula: 'math.ClozeMath',
  labelimagetextv2: 'labelImage.TextV2',
  labelimagedropdownv2: 'labelImage.DropDownV2',
  labelimagedragdropv2: 'labelImage.DragDropV2',
  classification: 'classify.Classification',
  association: 'classify.MatchList',
  orderlist: 'classify.OrderList',
  linkinglines: 'classify.LinkingLines',
  shorttext: 'essay.ShortText',
  longtextv2: 'essay.RichText',
  uploadfile: 'other.UploadFile',
  pencil: 'other.Pencil',
  clicktofind: 'other.ClickToFind',
  statement: 'other.Statement',
  audiorecorder: 'other.AudioRecorder',
  wordsearch: 'other.WordSearch',
  crossword: 'other.Crossword',
};

/**
 * Resuelve el tipo de una actividad a partir de lo que traiga: la clave
 * `editorType.editorSubtype`, el `QT_n` (solo viene en el detalle) o, en
 * último caso, el `type` interno. Devuelve null si nada coincide.
 */
export function buscarTipo(pistas: {
  clave?: string | null;
  qt?: string | null;
  tipoInterno?: string | null;
}): TipoCatalogo | null {
  if (pistas.clave) {
    const t = POR_CLAVE.get(pistas.clave.toLowerCase());
    if (t) return t;
  }
  if (pistas.qt) {
    const t = POR_QT.get(pistas.qt);
    if (t) return t;
  }
  if (pistas.tipoInterno) {
    const clave = POR_TIPO_INTERNO[pistas.tipoInterno.toLowerCase()];
    if (clave) return POR_CLAVE.get(clave.toLowerCase()) ?? null;
  }
  return null;
}
