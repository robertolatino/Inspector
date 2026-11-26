# Sistema de diseño Edelvives

Copia local del «Sistema de diseño Edelvives» de la organización (artefacto de tipo *Design System* en
Claude, https://claude.ai/artifact/6yKbtfDq8MXmMJUhc712bV, sección **Interfaces**). La interfaz de Inspector se construye con sus clases `ev-*` y `hi-*`;
no se inventan colores, tamaños ni componentes fuera de él.

| Archivo | Origen en el sistema | Cambios |
| --- | --- | --- |
| `tokens.css` | `project/tokens.css` | Sin los `@font-face` del final (ver abajo) |
| `componentes.css` | `project/components/bundle.css` | Ninguno |
| `fuentes/TitilliumWeb-*.ttf`, `OFL-TitilliumWeb.txt` | `project/fonts/` | Solo Regular, Italic, SemiBold y Bold |
| `public/marca/*.png` | grupo de recursos **Logotipos** | Ninguno |
| `app/icon1.png`, `app/icon2.png`, `app/apple-icon.png` | grupo **Favicon** (16, 32 y 180 px) | Renombrados |

## Cómo se usa

- `app/globals.css` importa `tokens.css` en la capa `base` y `componentes.css` en `components`, para que
  las utilidades de Tailwind (capa `utilities`) puedan ajustar márgenes y layout sin pelearse con ellos.
- La paleta de Tailwind está restringida a los colores del sistema (`bg-naranja-100`, `text-neutro-500`,
  `border-neutro-300`…): las clases de colores por defecto (`slate`, `red`…) no existen.
- Titillium Web se sirve desde el propio servidor con `next/font/local` (`app/layout.tsx`), que expone
  `--font-titillium`: nunca desde el CDN de Google. Light y las cursivas de SemiBold y Bold no se usan
  en la interfaz y no se incluyen.
- `bundle.js` (el JavaScript del sistema) **no** se usa: manipula el DOM directamente y chocaría con
  React. El comportamiento de los componentes que lo necesitan (selector, control segmentado, modal,
  cabecera con drawer, menú) está reimplementado en `components/ui/` siguiendo las guías del sistema.

## Actualizar

Cuando cambie el sistema, vuelve a copiar `tokens.css` (quitando los `@font-face`) y
`components/bundle.css` desde el artefacto y revisa en `components/ui/` los componentes cuyo marcado haya
cambiado (`project/components/<Componente>/README.md` y `preview.html`).
