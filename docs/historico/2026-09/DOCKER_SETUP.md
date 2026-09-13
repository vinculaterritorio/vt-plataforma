# Docker Setup — VinculaTerritorio

**Requerimientos:** Docker Desktop instalado en tu máquina  
**Descargar:** https://www.docker.com/products/docker-desktop

## Arranque Rápido (3 pasos)

### 1. Cargar variables de entorno (una sola vez)

**Windows PowerShell:**
```powershell
# Cargar variables de .env.docker en la sesión
Get-Content .env.docker | ForEach-Object {
  if ($_ -match '^\s*([^#][^=]*?)=(.*)$') {
    $name = $matches[1]; $value = $matches[2]
    [Environment]::SetEnvironmentVariable($name, $value, "Process")
  }
}
```

**Linux / Mac / Git Bash:**
```bash
export $(cat .env.docker | xargs)
```

### 2. Levantar los contenedores

```bash
docker-compose up -d
```

Salida esperada:
```
Creating vt_postgres ... done
Creating vt_api ... done
Creating vt_web ... done
```

### 3. Verificar que todo corre

```bash
docker-compose ps
```

Deberías ver 3 contenedores en estado `Up`.

## Acceso

| Servicio | URL | Puerto |
|----------|-----|--------|
| **Frontend** | http://localhost:3000 | 3000 |
| **API** | http://localhost:3001/api/v1 | 3001 |
| **PostgreSQL** | localhost:55432 | 55432 |

## Flujo de Autenticación (Completo)

Con Docker, el flujo OAuth de Google funciona completamente:

1. Accede a http://localhost:3000
2. Haz clic en "Iniciar sesión"
3. Autoriza con Google (o cuenta de prueba)
4. Se provisiona la identidad en PostgreSQL
5. Se activa el contexto y ves:
   - Perfil del usuario
   - Menú de navegación
   - Necesidades de tu organización

## Comandos Útiles

### Ver logs

```bash
# Todos los servicios
docker-compose logs -f

# Solo API
docker-compose logs -f api

# Solo Frontend
docker-compose logs -f web

# Solo PostgreSQL
docker-compose logs -f postgres
```

### Parar contenedores

```bash
docker-compose down
```

**Nota:** Los datos de PostgreSQL se preservan en un volumen `postgres_data`. Para limpiar:

```bash
docker-compose down -v  # Borra volúmenes también
```

### Rebuildar después de cambios

```bash
# Reconstruir imagenes
docker-compose build

# O con --no-cache para una build limpia
docker-compose build --no-cache

# Luego levantar de nuevo
docker-compose up -d
```

### Ejecutar comandos dentro de contenedores

```bash
# Tests del API
docker-compose exec api pnpm --dir apps/api test

# Tests del Frontend
docker-compose exec web pnpm --dir apps/web test

# Acceso a PostgreSQL
docker-compose exec postgres psql -U vt_migrator -d vt_dev
```

## Estructura

```
F:\Code\VT\
├── docker-compose.yml          ← Orquestación
├── .env.docker                 ← Variables (credenciales)
├── vinculaterritorio-repo/
│   ├── Dockerfile.api          ← Build del backend
│   ├── Dockerfile.web          ← Build del frontend
│   ├── db/migrations/          ← Migraciones SQL (auto-ejecutadas)
│   ├── apps/api/               ← Backend (NestJS)
│   └── apps/web/               ← Frontend (Next.js)
```

## Troubleshooting

### "Port 3000 is already in use"

```bash
# Cambiar puerto en docker-compose.yml
# Linea: `- "3001:3000"` → `- "3001:3000"` (mapeo de puertos)

# O terminar proceso que ocupa el puerto
# Windows: taskkill /IM node.exe /F
# Linux/Mac: lsof -i :3000 | kill -9 <PID>
```

### "Cannot connect to PostgreSQL"

El healthcheck tarda hasta 30 segundos. Espera y reintenta:

```bash
docker-compose logs postgres
```

Debe terminar con: `"database system is ready to accept connections"`

### "Build failed: no such file"

Asegúrate de estar en `F:\Code\VT\` (la raíz, no dentro de `vinculaterritorio-repo/`):

```bash
cd F:\Code\VT
docker-compose up
```

### Limpiar todo y empezar de nuevo

```bash
docker-compose down -v
docker system prune -a  # ⚠️ Borra todas las imágenes no usadas
docker-compose up --build
```

## Roadmap

- [ ] Agregar Redis para sesiones distribuidas (P-25 producción)
- [ ] Nginx como reverse proxy (staging/producción)
- [ ] Variables `docker-compose.prod.yml` para Vercel/Railway

---

**Generado:** 2026-09-02  
**ROL:** DevOps/Backend  
**Sesión:** https://claude.ai/code/session_01Bg25AC14mjvJ8fZhzVd3Qx
