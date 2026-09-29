-- V-03 · CUT inválidos en las tres tablas con territorio.
-- Hoy las cuatro columnas tienen FK, así que el valor esperado es 0 por
-- construcción. El control existe para el día en que una FK se retire o una
-- carga masiva la desactive: entonces es lo único que avisa.
-- Última fila: `territory` de texto que no casa con ningún nombre de comuna.
-- Es INFORMATIVA («no normalizado» no es «inválido») y no suma al veredicto.
SELECT 'need.commune_cut', count(*) FROM need n
 WHERE n.commune_cut IS NOT NULL AND NOT EXISTS (SELECT 1 FROM comuna c WHERE c.cut = n.commune_cut);
SELECT 'organization.comuna_cut', count(*) FROM organization o
 WHERE o.comuna_cut IS NOT NULL AND NOT EXISTS (SELECT 1 FROM comuna c WHERE c.cut = o.comuna_cut);
SELECT 'organization_cobertura.comuna_cut', count(*) FROM organization_cobertura oc
 WHERE oc.comuna_cut IS NOT NULL AND NOT EXISTS (SELECT 1 FROM comuna c WHERE c.cut = oc.comuna_cut);
SELECT 'organization_cobertura.region_codigo', count(*) FROM organization_cobertura oc
 WHERE NOT EXISTS (SELECT 1 FROM region r WHERE r.codigo = oc.region_codigo);
SELECT 'informativo:need.territory_no_normalizado', count(*) FROM need n
 WHERE n.territory IS NOT NULL AND btrim(n.territory) <> ''
   AND NOT EXISTS (SELECT 1 FROM comuna c WHERE lower(c.nombre) = lower(btrim(n.territory)));
