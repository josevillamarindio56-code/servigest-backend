# Convenciones de Git

## Ramas
- `main`: versión estable (solo entra por pull request desde `develop`).
- `develop`: integración del equipo.
- `feature/<integrante>-<tema>`: trabajo diario. Ej: `feature/i1-login-jwt`.

## Reglas
1. Nadie hace push directo a `main` ni a `develop`.
2. Todo cambio entra por Pull Request con al menos **1 revisión de otro integrante**.
3. Commits pequeños y frecuentes, con tu propio usuario (el aporte individual se verifica en Git).
4. Nunca subir `.env`, contraseñas ni secretos.

## Formato de commits
```
tipo: descripción corta en minúsculas
```
Tipos: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`.

Ejemplos:
- `feat: agrega login con JWT`
- `fix: corrige validación de transición de estado`
- `test: agrega pruebas de asignación por especialidad`

## Flujo diario
```bash
git checkout develop
git pull origin develop
git checkout -b feature/i1-login-jwt
# ... trabajar ...
git add .
git commit -m "feat: agrega login con JWT"
git push origin feature/i1-login-jwt
# abrir Pull Request hacia develop en GitHub
```
