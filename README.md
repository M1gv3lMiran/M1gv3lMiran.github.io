# Mis webs

Escaparate con vista previa y descripción de cada proyecto. Los prompts y las skills no se enseñan.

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

## Que una IA escriba el prompt y las skills

La página `conectar.html`, que no está enlazada en la portada, da la dirección de un servidor MCP que está en Cloudflare Workers. Con
él, una IA puede ver los proyectos, leer su código y escribir la descripción, el
prompt y las skills. También puede añadir o cambiar skills de la biblioteca. No puede
añadir proyectos, ni borrar proyectos o skills.

## Skills

`skills.json` tiene la lista. Las propias guardan sus archivos en `skills/<id>/` y se
pueden descargar. Las de otras personas solo se enlazan. Se gestionan en «Subir
proyecto», apartado «Skills».

Para entrar hay que usar la cuenta de GitHub dueña del escaparate. El permiso viene de
una GitHub App instalada solo en este repositorio.

