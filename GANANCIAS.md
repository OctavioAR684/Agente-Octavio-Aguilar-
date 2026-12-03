# Cómo ganar dinero con Cazaofertas MX

La app ya puede cobrar comisiones: cuando alguien toca "Ir a la tienda" y compra, la tienda te paga un porcentaje de la venta, y al comprador no le cuesta más. Solo falta inscribirte en los programas de afiliados y pegar tus códigos en GitHub. La app los aplica sola a los enlaces.

> **Tu sitio web para inscribirte:** los programas piden un sitio o una app donde vas a poner los enlaces. Usa tu versión web, que ya es pública:
> **https://cazaofertas.octavioaguilar745.workers.dev**
> Cuando la app esté en Google Play, agrega también ese enlace.

## Orden recomendado

| # | Programa | Comisión | Dificultad | Qué pegas en GitHub |
|---|---|---|---|---|
| 1 | Amazon Afiliados México | Hasta 10% según la categoría | Fácil: se activa con un código | `AMAZON_TAG` |
| 2 | Mercado Libre Afiliados | Hasta 24% según la categoría | Media: piden revisión | `AFFILIATES` |
| 3 | Redes de afiliados (Admitad, Awin, Soicos) | Coppel, Liverpool, Walmart y cientos más | Media: te inscribes a cada tienda | `AFFILIATES` |

---

## 1. Amazon Afiliados México (empieza por aquí)
1. Entra a **https://afiliados.amazon.com.mx** y toca **Regístrate**. Usa tu cuenta de Amazon de siempre.
2. Cuando te pregunte por tu sitio, pega `https://cazaofertas.octavioaguilar745.workers.dev` y descríbelo así: *"Comparador de precios de tiendas de México. Los usuarios buscan un producto y ven precios de varias tiendas, incluida Amazon."*
3. Al terminar te da tu **ID de tienda**, algo como `tunombre-20`.
4. En GitHub → *Settings → Secrets and variables → Actions* → **New repository secret**:
   - Nombre: `AMAZON_TAG`
   - Valor: tu ID de tienda, por ejemplo `tunombre-20`
5. Escríbele a Claude "activa los afiliados" (o sube cualquier cambio) para volver a publicar. Desde ese momento, cada enlace de Amazon en la app lleva tu código.

Amazon revisa tu cuenta después de tus primeras ventas: si no hay ventas en los primeros meses, la cierra y puedes volver a solicitar. Revisa las condiciones vigentes en su página al inscribirte.

## 2. Mercado Libre Afiliados
1. Entra a **https://www.mercadolibre.com.mx/l/afiliados** → **Unirme ahora**, con tu cuenta de Mercado Libre.
2. Registra tu sitio (el enlace de arriba) y tus redes sociales si tienes. Mercado Libre revisa la solicitud y te avisa por correo.
   - Solo es para quien **no vende** en Mercado Libre. Si vendes ahí, inscríbete con otra cuenta.
3. Ya aprobado, desde su panel generas enlaces de afiliado. Pregúntales en su soporte cuál es el formato de enlace para un **sitio o app que manda tráfico a búsquedas** (en lugar de un producto fijo).
4. Pásale a Claude el formato que te den (sin contraseñas). Claude arma el valor de `AFFILIATES` para que todos los enlaces de Mercado Libre de la app lo usen.

## 3. Coppel, Liverpool, Walmart y otras tiendas (redes de afiliados)
Las tiendas grandes de México pagan comisiones a través de redes de afiliados. Te inscribes una vez en la red y luego pides entrar al programa de cada tienda.

1. Crea cuenta de **publisher** (afiliado) en una o varias de estas redes:
   - **Admitad**: https://www.admitad.com (Coppel y otras tiendas mexicanas)
   - **Awin México**: https://www.awin.com (marcas de Liverpool, viajes, moda)
   - **Soicos**: https://www.soicos.com (Coppel y comercio latinoamericano)
2. Registra tu sitio (el enlace de arriba) como espacio publicitario.
3. Busca las tiendas que aparecen en la app (Coppel, Liverpool, Walmart, Elektra, Sears, Office Depot, Innovasport…) y toca **Unirse** o **Apply**. Cada tienda te aprueba por separado.
4. En cada tienda aprobada busca **Deeplink** o **Enlace profundo**. Te da un enlace con el destino al final, por ejemplo `https://ad.admitad.com/g/abc123/?ulp=`.
5. Junta todos en un solo secreto de GitHub llamado `AFFILIATES`, así (cambia los valores por los tuyos):
   ```json
   {
     "coppel":    { "wrap": "https://ad.admitad.com/g/abc123/?ulp={url}" },
     "liverpool": { "wrap": "https://www.awin1.com/cread.php?awinmid=000&awinaffid=000&ued={url}" }
   }
   ```
   El nombre de la tienda va en minúsculas y sin espacios ni acentos: `coppel`, `liverpool`, `walmart`, `elektra`, `sears`, `officedepot`, `innovasport`, `mercadolibre`. Si no estás seguro del formato, pásale el texto a Claude y te lo arma.

Los botones de "Búscalo directo en la tienda" y los resultados de esas tiendas usarán tus enlaces automáticamente.

## 4. Lo que la app ya hace por ti
- Manda a la persona **directo a Amazon y Mercado Libre** (no a Google), para que cuente tu comisión.
- Agrega tu código o tu enlace de afiliado a cada tienda que configures.
- Muestra un aviso breve: "Algunos enlaces pueden darnos una comisión, sin costo extra para ti". Las tiendas y Profeco piden avisarle al usuario.
- **No cambia el orden de los precios por comisión:** siempre va del más barato al más caro. Eso es lo que hace que la gente confíe en la app y regrese.

## 5. Impuestos (importante)
Las comisiones son ingresos y el SAT las grava. Para cobrar, varias redes te piden **RFC** y datos fiscales. Revisa con tu contador en qué régimen te conviene darte de alta (por ejemplo, Actividades Empresariales o RESICO) antes de recibir pagos.

## 6. Para más adelante
- **Publicidad en la app (Google AdMob):** pagan por anuncios mostrados. Conviene cuando tengas miles de usuarios, porque los anuncios hacen la app menos agradable.
- **Versión Premium:** por ejemplo, alertas ilimitadas o avisos más rápidos con una suscripción mensual.
- **Crecer usuarios:** cuantas más personas usen la app, más comisiones. Compartir ofertas en grupos de Facebook y en TikTok funciona muy bien en México.
