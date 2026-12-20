# GrokBotBasicExample

Lista de tareas pequeña para probar agentes en paralelo. Es un repositorio de prueba, no un producto.

- `backend/`: Java 21, Spring Boot 3.5, Maven. API REST en `/api/tasks`, datos en memoria.
- `frontend/`: React, Vite y TypeScript. En desarrollo, Vite reenvía `/api` a `localhost:8080`.

## Requisitos

Java 21 y Node 22 o superior (los tests pasan con Node 22.24). Maven no hace falta: los scripts usan el Maven Wrapper de `backend/`, que lo descarga la primera vez.

## Comandos

Ejecuta todo desde la raíz del repositorio.

| Qué | Comando |
| --- | --- |
| Instalar el front | `npm --prefix frontend ci` |
| Todos los tests | `npm test` |
| Solo tests del back | `npm run test:backend` |
| Solo tests del front | `npm run test:frontend` |
| Compilar todo | `npm run build` |
| Arrancar el back (puerto 8080) | `npm run dev:backend` |
| Arrancar el front (puerto 5173) | `npm run dev:frontend` |

Para verlo funcionar, arranca el back y el front en dos terminales y abre <http://localhost:5173>.

## API

| Método | Ruta | Cuerpo | Respuesta |
| --- | --- | --- | --- |
| `GET` | `/api/tasks` | | `200` con la lista ordenada por `id` y la cabecera `X-Total-Count` (recuento tras filtrar, antes de paginar). Query opcional: `status` (`open` o `done`; si falta, todas; cualquier otro valor, vacío o en otro caso, es `400`; no se acepta `all`), `page` (entero `>= 0`) y `size` (entero de `1` a `100`). Sin `page` ni `size`, la lista filtrada completa; con `size` y sin `page`, `page` es `0`; con `page` y sin `size`, `400`; `page` negativo o `size` fuera de rango, `400`; una página más allá del final es `200` con `[]` y el `X-Total-Count` filtrado |
| `POST` | `/api/tasks` | `{"title": "..."}` | `201` con la tarea (título recortado), `400` si el título falta, está vacío o en blanco |
| `PUT` | `/api/tasks/{id}` | `{"title": "..."}` | `200` con la tarea (`id`, `title`, `done`, `createdAt`; título recortado con `strip()`; `done` y `createdAt` no cambian), `400` si el título falta, está vacío o en blanco (mismo error que `POST`), `404` si no existe. Un título repetido o idéntico al actual también es `200` |
| `PATCH` | `/api/tasks/{id}` | `{"done": true}` o `{"done": false}` | `200` con la tarea, `400` si `done` falta o es `null` (mismo formato de error que `POST` con título inválido), `404` si no existe |
| `PATCH` | `/api/tasks/pending` | `{"done": true}` | `204` con cuerpo vacío. Marca como hechas todas las tareas pendientes, también las que un filtro no muestra. Las tareas ya hechas conservan `id`, `title`, `done` y `createdAt`. Si no hay pendientes, también `204` y no cambia ninguna tarea. `400` si falta el cuerpo, falta `done` o `done` no es `true` (mismo formato de error que `PATCH /api/tasks/{id}`) |
| `DELETE` | `/api/tasks/{id}` | | `204`, `404` si no existe |
| `DELETE` | `/api/tasks/completed` | | `204` con cuerpo vacío, también si no hay tareas completadas. Las tareas abiertas no cambian |
