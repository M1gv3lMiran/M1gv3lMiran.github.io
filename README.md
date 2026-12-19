# Mis webs

Escaparate con vista previa, descripción, prompt y skills de cada proyecto.

## Publicarlo por primera vez

1. Crea un repositorio público llamado `tu-usuario.github.io`.
2. Sube el contenido de esta carpeta, con `index.html` en la raíz.
3. En Settings > Pages, elige la rama `main` y la carpeta `/ (root)`.

La dirección será `https://tu-usuario.github.io`.

## Añadir, cambiar o borrar proyectos

Pulsa «Subir proyecto» y rellena los datos. Solo se admiten webs de tu GitHub Pages
o carpetas de tu ordenador. GitHub Actions hace las fotos y las guarda en `capturas/`.

Necesitas una clave de GitHub limitada a este repositorio, con «Contents» en «Read
and write». La página explica cómo crearla y no la guarda. Cualquiera puede ver el
botón, pero sin la clave no puede cambiar nada.

## Que Claude escriba el prompt y las skills

`herramientas/mcp-escaparate.mjs` es un servidor MCP sin dependencias. Permite a
Claude ver los proyectos, leer su código y escribir la descripción, el prompt y las
skills. No puede añadir, borrar ni cambiar la dirección de las webs.

1. Guarda la clave en el Llavero del Mac. Te la pedirá sin mostrarla:
   `security add-generic-password -U -a escaparate -s escaparate-github -w`
2. Añádelo a Claude Code:
   `claude mcp add --scope user escaparate -- node /ruta/a/mcp-escaparate.mjs`

Todo lo que subas es público. No incluyas claves, datos personales ni gastos reales.

Fuente: Public Sans, con licencia en `OFL.txt`.
