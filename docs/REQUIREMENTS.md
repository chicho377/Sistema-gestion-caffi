# REQUIREMENTS.md

> Vigencia de inventario 4B: D-23 complementa D-22 y prevalece en valoración de salidas/devoluciones según la sección final de este documento. Implementación 4B autorizada posteriormente y verificada en PHASE4B_VERIFICATION.md.

# Mini Sistema para Emprendimiento de Crochet

Las decisiones aprobadas para V1 y su trazabilidad se encuentran en [DECISIONS.md](DECISIONS.md). Los puntos allí marcados como pendientes no constituyen reglas funcionales aprobadas.

## 1. Objetivo

Desarrollar una aplicación web de gestión para un emprendimiento de crochet que permita administrar:

- clientes;
- productos;
- pedidos;
- pagos;
- ingresos;
- gastos;
- materiales;
- empaques;
- impresiones;
- envíos;
- horas de trabajo;
- costeo;
- rentabilidad.

La aplicación debe estar disponible mediante Internet, utilizar Supabase como plataforma de base de datos y servicios asociados, contar con autenticación segura y desplegarse mediante Vercel.

La persona administradora debe poder conocer en todo momento:

- qué pedidos existen;
- cuánto ha pagado cada cliente;
- cuánto falta por cobrar;
- cuánto dinero ha ingresado;
- cuánto se ha gastado;
- qué materiales están disponibles;
- cuánto tiempo se ha invertido en cada proyecto;
- costo real;
- margen;
- ganancia.

## 2. Alcance general

- Aplicación web 100 % responsive y mobile-first.
- Misma funcionalidad en celular, tablet y computadora.
- Acceso privado mediante login.
- Recuperación de contraseña por correo utilizando Google SMTP configurado para el proyecto.
- Supabase PostgreSQL para persistencia.
- Supabase Auth para autenticación.
- Supabase Storage para imágenes y comprobantes cuando corresponda.
- Despliegue con Vercel.
- Protección de credenciales y variables sensibles.
- Gestión integral del ciclo de cada pedido.

## 3. Arquitectura tecnológica requerida

| Componente | Tecnología / propósito |
|---|---|
| Aplicación web | Interfaz web 100 % responsive y mobile-first |
| Base de datos | Supabase PostgreSQL |
| Autenticación | Supabase Auth |
| Archivos | Supabase Storage |
| Correo | Google SMTP para recuperación de contraseña |
| Despliegue | Vercel |
| Seguridad | HTTPS, RLS, validaciones, protección de secretos |

## 4. Módulos

| Módulo | Función | Prioridad |
|---|---|---|
| Autenticación y usuarios | Login, sesión, recuperación, control de acceso | Crítica |
| Clientes | Registro, contacto e historial | Alta |
| Productos | Catálogo, fotografías, materiales | Alta |
| Pedidos / Ventas | Gestión completa del pedido | Alta |
| Pagos e Ingresos | Dinero efectivamente recibido | Alta |
| Gastos | Registro y clasificación | Alta |
| Control de horas | Cronómetro por pedido | Alta |
| Costeo y rentabilidad | Costo real, margen y ganancia | Alta |
| Configuración | Parámetros generales | Alta |
| Inventario | Materiales, empaques e insumos | Media |
| Envíos / Entregas | Entrega y seguimiento | Media |
| Dashboard | Resumen de negocio | Media |
| Reportes | Consultas y exportaciones | Media |
| Auditoría | Trazabilidad | Media |

## 5. Requerimientos funcionales

### 5.1 Autenticación y usuarios

**RF-AUT-01 — Inicio de sesión**  
Solicitar correo electrónico y contraseña antes de permitir acceso a módulos internos.

**RF-AUT-02 — Validación de credenciales**  
Validar mediante Supabase Auth. Si son correctas, redirigir al Dashboard. Si no, mostrar mensaje genérico de acceso inválido.

**RF-AUT-03 — Protección de rutas**  
Ninguna pantalla interna ni información empresarial puede quedar disponible para un usuario no autenticado.

**RF-AUT-04 — Manejo de sesión**  
Mantener la sesión mientras sea válida. Si expira o es invalidada, redirigir a login.

**RF-AUT-05 — Cerrar sesión**  
Permitir cerrar sesión desde la interfaz.

**RF-AUT-06 — Recuperación de contraseña**  
El login debe incluir “¿Olvidaste tu contraseña?”.

**RF-AUT-07 — Correo de recuperación**  
Supabase Auth inicia el proceso y Google SMTP envía el mensaje.

**RF-AUT-08 — Restablecimiento**  
El enlace dirige a una pantalla para ingresar y confirmar nueva contraseña.

**RF-AUT-09 — Vigencia**  
El enlace debe tener vigencia limitada y ser validado antes del cambio.

**RF-AUT-10 — Confirmación**  
Al actualizar la contraseña, mostrar confirmación y regresar al login.

**RF-USR-01 — Usuarios autorizados**  
Administrar nombre, correo, estado, rol, fecha de creación y, cuando sea posible, último acceso.

**RF-USR-02 — Estado**  
Activo / Inactivo. Usuario inactivo no puede ingresar.

La inactivación impide acceso y operación incluso si el usuario tenía una sesión anterior.

**RF-USR-03 — Roles**  
Como mínimo: Administrador y Colaborador.

**RF-USR-04 — Permisos V1**

Administrador tiene acceso completo conforme a las reglas de integridad e historial. Colaborador trabaja con clientes, productos, pedidos, cronómetro, inventario y envíos; registra pagos y gastos; consulta saldo pendiente necesario para operar pedidos. No administra usuarios, modifica configuración financiera, realiza anulaciones financieras, modifica sesiones históricas ni consulta auditoría, costos, márgenes o reportes financieros globales. Registrar gastos requiere ingresar su monto, sin habilitar consulta financiera general. Aplicar restricciones en datos y servicios, además de UI.

D-20 permite consultar importes y comprobantes de gastos propios; Colaborador no consulta gastos ajenos. Solo edita descripción/notas y comprobante propios mientras el gasto esté activo. Categorías de gastos e ingresos manuales son exclusivos de Administración para su gestión; Colaborador puede consultar las categorías necesarias para registrar gastos.

**RF-USR-05 — Alta privada V1**

Sin registro público. Primer Administrador provisionado manualmente una sola vez en Supabase. Después, únicamente Administrador crea/invita usuarios mediante capacidades administrativas de Supabase ejecutadas exclusivamente en servidor. Inicialmente `collaborator`, salvo acción administrativa explícita autorizada; siempre con registro en `profiles`. El invitado recibe correo para establecer/confirmar acceso. Solo Administrador modifica rol/estado y ningún usuario modifica su propio rol ni se eleva privilegios. `service_role` nunca se expone al navegador.

### 5.2 Clientes

**RF-CLI-01 — Mantenimiento**  
Crear, editar, consultar y desactivar clientes.

**RF-CLI-02 — Datos**  
Nombre, teléfono/WhatsApp, correo, dirección, ubicación y notas.

**RF-CLI-03 — Validaciones**  
Validar formato de correo y teléfonos apropiados para el uso del emprendimiento.

**RF-CLI-04 — Historial**  
Consultar pedidos, total comprado, total pagado, saldo pendiente y última compra.

**RF-CLI-05 — Conservación**  
Clientes con historial no se eliminan físicamente; se desactivan.

### 5.3 Productos

**RF-PRO-01 — Catálogo**  
Crear, editar, consultar y desactivar productos.

**RF-PRO-02 — Información**  
Código/SKU único, nombre, categoría, descripción, precio base, tiempo estimado y estado.

En V1 el estado es activo/inactivo mediante `is_active`; no mantener un segundo estado redundante.

**RF-PRO-03 — Personalización**  
Indicar si el producto puede personalizarse y registrar observaciones.

**RF-PRO-04 — Materiales**  
Relacionar materiales normalmente utilizados.

**RF-PRO-05 — Fotografías**  
Imagen principal y fotografías de referencia almacenadas de forma segura.

**RF-PRO-06 — Duplicación**  
Permitir duplicar un producto para crear variantes.

### 5.4 Pedidos / Ventas

**RF-PED-01 — Creación**  
Crear pedidos asociados a un cliente con UUID interno desde su creación. El número comercial único, por ejemplo `PED-2026-00001`, se asigna al confirmar, no durante Cotización.

Formato inicial aprobado `PED-AAAA-00001`, reinicio anual y generación atómica en servidor/base de datos, sin duplicados concurrentes. Identificador asignado estable. Proyecto y pedido son sinónimos en V1; no existe entidad de proyectos independiente.

D-19: confirmar asigna atómicamente número y confirmed_at. Cotización no consume consecutivo. En históricos autorizados el año del número corresponde al año de confirmed_at en America/Costa_Rica, no necesariamente al de creación del registro.

**RF-PED-02 — Detalle**  
Registrar:

- fecha del pedido;
- fecha de entrega solicitada por el cliente;
- producto;
- cantidad;
- personalización;
- precio unitario;
- descuentos;
- precio total.

Permitir descuento por línea y descuento general. Suma de cantidad × precio unitario menos descuentos de líneas = subtotal; subtotal menos descuento general = total final. Aplicar cada descuento una sola vez.

D-20: cantidad vendida entera positiva. Precio e importes máximo 2 decimales; calcular cada línea con su descuento y redondear a 2, sumar líneas ya redondeadas, aplicar descuento general y obtener total a 2 decimales. Conservar descuentos monetarios de línea/general; no añadir modalidades. UI/API rechazan mayor escala. D-21: ROUND HALF UP a 2 decimales, también en servidor/BD.

Admitir líneas de catálogo y personalizadas: en estas product_id NULL, nombre/cantidad/precio obligatorios y descripción opcional. Confirmar exige al menos una línea activa. Guardar snapshots comerciales suficientes (nombre, descripción aplicada, SKU cuando exista, precio, cantidad, descuento y personalización) sin depender de cambios futuros del catálogo. No seleccionar clientes/productos inactivos en altas normales; conservar referencias existentes. Admin puede utilizarlos en históricos autorizados.

**RF-PED-03 — Días restantes**  
Calcular automáticamente días calendario restantes a la fecha solicitada.

**RF-PED-04 — Advertencia preventiva**  
Cuando falten 7 o 6 días, mostrar amarillo con “Próximo a entregar” y días restantes.

**RF-PED-05 — Advertencia crítica**  
Cuando falten 5 días o menos, mostrar rojo con “Entrega próxima” y días restantes.

**RF-PED-06 — Pedido vencido**  
Si la fecha pasó y el pedido no está Entregado ni Cancelado, mostrar rojo, “Atrasado” y días de atraso.

**RF-PED-07 — Visualización de alertas**  
Mostrar alertas en:

- listado de pedidos;
- detalle del pedido;
- dashboard.

No depender solo del color. Incluir texto y/o icono. Ocultar alerta al Entregar o Cancelar.

**RF-PED-08 — Adelanto**  
Registrar porcentaje y monto de adelanto solicitado/recibido. Valor habitual configurable: 50 %.

Porcentaje calculado sobre total final. Conservar monto originalmente solicitado (`deposit_required_amount` o equivalente), sin recalcularlo silenciosamente con cambios posteriores.

El porcentaje se toma al pasar de Cotización a Confirmado; en esa transición se persiste deposit_required_amount y el porcentaje aplicado. Cambios posteriores en Configuración no modifican esos valores históricos.

Antes de confirmar, solo Admin puede fijar un porcentaje especial auditado; de otro modo se toma el habitual vigente al confirmar. Guardar deposit_percentage_applied. Cambios posteriores del total tampoco reescriben el adelanto histórico. Umbral operativo = min(deposit_required_amount, total_actual); cumplimiento se muestra separado del estado financiero.

**RF-PED-09 — Saldo**  
Saldo = total del pedido - pagos válidos recibidos.

**RF-PED-10 — Pagos posteriores**  
Permitir múltiples pagos hasta completar el total.

No permitir sobrepagos en V1, tampoco por operaciones concurrentes o reducción del total por debajo de pagos válidos.

**RF-PED-11 — Notas y referencias**  
Notas, instrucciones especiales y fotografías.

**RF-PED-12 — Relaciones**  
Vincular con pagos, gastos, horas trabajadas, materiales y envío.

**RF-PED-13 — Estado productivo**  
Estados:

- Cotización
- Confirmado
- En producción
- Listo
- Entregado
- Cancelado (con motivo e historial conservado)

Flujo ordinario: Cotización → Confirmado → En producción → Listo → Entregado, sin saltos. Confirmado → Cotización prohibido. Admin y Colaborador operan el flujo ordinario según D-01, salvo confirmación de total cero reservada a Admin. Pasar a producción exige cubrir el umbral operativo de adelanto o override Admin con motivo y auditoría. Entregar no exige saldo cero. Cancelado es terminal; continuar exige nuevo pedido. Admin puede corregir/reabrir con motivo y auditoría; Entregado → Listo explícitamente permitido. D-21: retrocesos solo Admin activo, un estado por operación: En producción → Confirmado, Listo → En producción y Entregado → Listo; motivo, actor, timestamp y auditoría before/after obligatorios. Colaborador solo cancela Cotización; cancelar Confirmado/En producción/Listo exige Admin. Entregado no se cancela directamente: primero reapertura a Listo, luego cancelación; ambas Admin con motivo. Matriz en ARCHITECTURE.md.

**RF-PED-14 — Estado financiero**  
Estado derivado, independiente del productivo y nunca editable manualmente:

- Sin adelanto
- Abonado (partially_paid)
- Pagado

Sin adelanto: total > 0 y pagos válidos = 0. Abonado: 0 < pagos válidos < total. Pagado: pagos válidos >= total; incluye total cero autorizado sin crear un pago cero. La integridad prohíbe pagos superiores al total. Cumplimiento del adelanto es un indicador distinto.

**RF-PED-15 — Cancelación**  
Permitir cancelar conservando historial y motivo.

Motivo obligatorio; se permite cancelar con pagos. Cancelar no anula pagos válidos ni elimina su ingreso. Reembolsos fuera de V1, reservados como funcionalidad futura.

La cancelación conserva todos los pagos, no genera devolución automática y excluye al pedido de ventas activas y utilidad realizada, sin alterar ingresos efectivamente recibidos.

D-21: Colaborador cancela únicamente Cotización. Cancelar Confirmado/En producción/Listo requiere Admin. Entregado no admite cancelación directa; Admin debe reabrir a Listo con motivo y luego cancelar con motivo, conservando evidencia separada de ambas acciones. Cancelado es terminal.

**RF-PED-16 — Edición y cierre financiero (D-19)**

En Cotización el pedido puede modificarse libremente dentro de validaciones/permisos. Después de Confirmado, cambios de cantidades, precios o descuentos se auditan y recalculan saldo. Total final nunca inferior a pagos válidos recibidos, también bajo concurrencia. Entregado bloquea modificaciones financieras normales del pedido; D-20 contempla reapertura Entregado → Listo solo Admin con motivo/auditoría, y permite cobrar saldo sin reabrir. Preparación documental, sin implementación todavía.

Cliente editable en Cotización; después de confirmar exige Admin y motivo, y se prohíbe si existen pagos válidos. Conservar historia del cliente aplicado en los pagos anulados, sin reescribirla al cambiar el cliente actual.

**RF-PED-17 — Total cero excepcional (D-19)**

Solo Admin confirma un total cero, con motivo obligatorio y auditoría. Cambios posteriores de líneas, cantidades, precios o descuentos invalidan la autorización anterior; si el pedido confirmado queda en cero debe existir nueva autorización válida, sin reutilizar la previa. Estado derivado Pagado; nunca crear un pago ficticio de cero.

**RF-PED-18 — Históricos y fechas (D-20)**

Solo Admin crea registros históricos. created_at registra el instante real de alta; fechas comerciales pueden ser anteriores. Aplicar la cronología definitiva D-21 de RF-FIN-02. Número comercial nunca se renumera automáticamente. Corrección auditada de confirmed_at admitida dentro del mismo año del consecutivo; cambio de año bloqueado en operación normal y reservado a tratamiento administrativo excepcional.

**RF-PED-19 — Entrega vigente y reapertura (D-21)**

Listo → Entregado fija delivered_at con fecha/hora efectiva, no futura y >= confirmed_at. Entregado → Listo requiere Admin activo, motivo, actor, timestamp y auditoría before/after; deja delivered_at NULL y conserva la fecha anterior en auditoría. Nueva entrega fija nueva fecha efectiva. delivered_at solo existe mientras estado sea Entregado. Cobrar saldo posterior no cambia delivered_at ni exige reapertura.

### 5.5 Pagos e ingresos

**RF-PAG-01 — Registro de pago**  
Guardar pedido, cliente, fecha, monto, tipo, método, referencia y observaciones.

Monto CRC estrictamente mayor a cero, en decimal y máximo 2 decimales. Sin pagos cero ni sobrepagos. Admin y Colaborador registran pagos en Confirmado, En producción, Listo y Entregado. Sin pagos nuevos en Cotización ni Cancelado. Cobrar saldo de Entregado no requiere reapertura.

**RF-PAG-02 — Métodos**  
Efectivo, SINPE Móvil, Transferencia, Tarjeta y Otro.

**RF-PAG-03 — Múltiples pagos**  
Un pedido puede recibir varios pagos.

**RF-PAG-04 — Anulación**  
Un pago incorrecto se anula con motivo y trazabilidad; no se elimina definitivamente.

Anulación financiera exclusiva de Administrador con motivo, actor y fecha. Importe de pago creado inmutable; corregirlo exige anulación y nuevo pago sujeto al estado/saldo vigente. Anular un pago de un Cancelado no habilita un reemplazo allí. Nunca borrar físicamente.

**RF-ING-01 — Ingresos**  
Reconocer ingresos de pedidos automáticamente desde pagos válidos, sin crear una segunda fila de ingreso por pago. `payments` es su fuente oficial. Registrar ingresos ajenos a pedidos en `manual_income` o equivalente. El reporte combina ambas fuentes válidas mediante consulta/vista autorizada sin doble contabilización. Diferenciar ingreso de venta no cobrada.

**RF-ING-02 — Clasificación**  
Adelanto, pago final, venta de producto, tarjetas, stickers u otros.

**RF-ING-03 — Información**  
Fecha, monto, método, descripción y pedido relacionado cuando corresponda.

**RF-ING-04 — Ingresos manuales (D-20)**

Solo Admin crea/consulta/corrige/anula manual_income. Moneda CRC y monto estrictamente positivo, máximo 2 decimales. Nunca borrar físicamente; anulación conserva fila, actor, fecha y motivo. Los ingresos ligados a pedidos se obtienen únicamente de payments.

### 5.6 Gastos

**RF-GAS-01 — Registro**  
Fecha, monto, descripción, categoría, método de pago.

**RF-GAS-02 — Categorías**  
Materiales, empaques, impresiones, envíos, herramientas, publicidad, comisiones bancarias y otros.

**RF-GAS-03 — Relación**  
Permitir relación con pedido.

**RF-GAS-04 — Proveedor / comprobante**  
Proveedor opcional y comprobante opcional.

**RF-GAS-05 — Anulación**  
Gastos históricos se anulan, no se destruyen.

Anulación exclusiva de Administrador, con motivo y trazabilidad.

**RF-GAS-06 — Moneda y tasa histórica (D-20)**

Gastos estrictamente positivos en CRC o USD, máximo 2 decimales. Gasto USD conserva monto original, moneda, tasa aplicada, fecha de tasa y resultado CRC. Usar venta de referencia correspondiente a la fecha efectiva cuando exista; histórico sin tasa disponible solo puede completarlo Admin con tasa histórica, motivo y auditoría. Conservar fecha/procedencia real al utilizar última tasa válida ante fallo; no inventar referencia de otra fecha ni recalcular registros previos con exchange_rates. D-21: conversión decimal con tasa completa y ROUND HALF UP únicamente sobre equivalente final a 2 decimales.

**RF-GAS-07 — Permisos y comprobantes (D-20)**

Admin tiene lectura total, alta, corrección, anulación, comprobantes y gestión de categorías. Colaborador registra y consulta exclusivamente sus gastos/comprobantes; no ve listado global ni administra categorías ni anula. Tras registrar, solo modifica descripción/notas y comprobante propios mientras el gasto esté activo. No cambia monto, moneda, tasa, fecha, vínculo al pedido ni otros campos fuera de esa lista. Comprobantes privados y sin destrucción de historia al reemplazarlos; políticas tanto en metadatos como en Storage. Gastos nunca se borran físicamente.

### 5.7 Inventario

**RF-INV-01 — Existencias**  
Controlar hilo, lana, relleno, ojos de seguridad, accesorios, cajas, bolsas, stickers, tarjetas, etiquetas, papel de regalo y otros.

**RF-INV-02 — Material**  
Código, nombre, categoría, unidad, cantidad disponible, costo unitario y nivel mínimo.

Cantidades decimales para gramos, metros y otras unidades aplicables. Costos de consulta restringida a Administrador; Colaborador conserva capacidad operativa sin acceso a costeo.

**RF-INV-03 — Movimientos**  
Entradas, consumos, ajustes positivos, ajustes negativos y devoluciones.

Devolución al inventario registrada explícitamente como entrada de stock. Ajustes manuales requieren motivo y auditoría. Consumos conservan costo unitario aplicado históricamente; cambios de costo actual no recalculan consumos previos.

**RF-INV-04 — Trazabilidad**  
Fecha, cantidad, costo cuando corresponda, motivo, pedido y usuario.

**RF-INV-05 — Actualización automática**  
El stock se calcula a partir de movimientos. No modificar existencias sin movimiento.

No permitir stock negativo en operación normal, incluso ante movimientos concurrentes.

**RF-INV-06 — Stock bajo**  
Mostrar alerta cuando se llegue o baje del mínimo.

### 5.8 Envíos / Entregas

**RF-ENV-01 — Tipo**  
Retiro, envío o entrega personal.

En V1 existe máximo un registro de envío/entrega por pedido.

**RF-ENV-02 — Mensajería**  
Registrar empresa o servicio cuando corresponda.

**RF-ENV-03 — Costo**  
Registrar costo e indicar si paga cliente o negocio.

**RF-ENV-04 — Seguimiento**  
Dirección, fecha, número de guía, observaciones.

**RF-ENV-05 — Estados**  
Pendiente, Preparando, Enviado, Entregado.

Entregar el envío no cambia silenciosamente el pedido. Puede ofrecerse una acción explícita adicional para marcar el pedido Entregado.

### 5.9 Control de horas

**RF-HOR-01 — Cronómetro por pedido**  
Todo pedido/proyecto en producción debe mostrar tiempo acumulado.

**RF-HOR-02 — Controles**  
Iniciar, Pausar, Reanudar y Finalizar. Botones grandes y táctiles.

**RF-HOR-03 — Inicio**  
Al iniciar, crear sesión vinculada al pedido con fecha, hora y usuario.

**RF-HOR-04 — Pausa**  
Tiempo de pausa no cuenta como trabajo.

**RF-HOR-05 — Finalización**  
Cerrar sesión, calcular duración neta, sumar al total del pedido.

**RF-HOR-06 — Persistencia**  
El tiempo no depende de mantener la pantalla abierta. Estado y marcas de tiempo persisten en Supabase.

**RF-HOR-07 — Sesión activa única**  
Un usuario no mantiene dos cronómetros activos simultáneamente.

**RF-HOR-08 — Indicador persistente**  
Mostrar pedido activo y tiempo transcurrido desde otras pantallas internas, especialmente en móvil.

**RF-HOR-09 — Historial**  
Fecha, hora inicio, hora final, pausas, duración neta, actividad y usuario.

**RF-HOR-10 — Ajuste manual**  
Permitir corrección con motivo y registro en auditoría.

Solo Administrador modifica sesiones históricas.

**RF-HOR-11 — Actividad opcional**  
Ejemplos: tejido, ensamblaje, acabados, empaque.

**RF-HOR-12 — Costeo**  
Tiempo efectivo alimenta costo de mano de obra según valor/hora configurado.

Cada sesión conserva la tarifa por hora aplicada al iniciarse. No recalcular historia con la tarifa actual. Colaborador puede operar el cronómetro sin consultar esa tarifa ni costos derivados.

### 5.10 Costeo y rentabilidad

**RF-COS-01** Valor de hora configurable.  
**RF-COS-02** Costo de mano de obra automático.  
**RF-COS-03** Considerar materiales, empaque, impresiones, mano de obra, envío asumido y otros.  
**RF-COS-04** Calcular costo total real.  
**RF-COS-05** `Ganancia = Precio de venta - Costo real`.  
**RF-COS-06** `Margen (%) = Ganancia / Precio de venta × 100`.  
**RF-COS-07** Ganancia por hora cuando existan datos.  
**RF-COS-08** Comparar tiempo estimado vs. tiempo real.

**RF-COS-09 — Historia e imputación**

Nunca recalcular costos históricos con parámetros actuales. Sesiones, consumos y costos atribuibles pueden relacionarse opcionalmente con una línea (`order_item_id`) además del pedido; validar que pertenezca al mismo pedido. No duplicar costos representados en más de una fuente. La distribución de costos comunes requiere regla aprobada; no inventar prorrateos.

### 5.11 Dashboard

**RF-DAS-01 — Indicadores**

- ventas;
- ingresos recibidos;
- gastos;
- ganancia;
- saldo pendiente.

**RF-DAS-02 — Operación**

- pedidos en producción;
- próximos a entregar;
- atrasados;
- envíos pendientes;
- stock bajo.

Debe respetar alertas amarillas/rojas de Pedidos.

**RF-DAS-03** Horas trabajadas.  
**RF-DAS-04** Gráficos: ingresos vs. gastos, gastos por categoría, ventas por producto, evolución mensual.  
**RF-DAS-05** Filtros: Hoy, Semana, Mes, Año, rango personalizado.

**RF-DAS-06 — Acceso por rol**

Indicadores financieros globales, costos y márgenes solo para Administrador. Colaborador visualiza información operativa autorizada, incluido saldo por pedido; no recibe datos financieros restringidos en respuestas de la aplicación.

**RF-DAS-07 — Calendario y reconocimiento**

Zona horaria `America/Costa_Rica`, semana desde lunes. Ingresos por fecha efectiva del pago o recepción manual; gastos por fecha del gasto. Venta confirmada al pasar de Cotización a Confirmado. Ganancia realizada por período usa pedidos Entregados; ganancia estimada de activos se muestra separadamente. Conservar fecha/hora de confirmación y entrega para estos cálculos.

Confirmado representa venta comprometida; Entregado se utiliza para resultado realizado. Cancelado conserva historia, pero no integra ventas activas ni utilidad realizada. Esta definición exige conservar estados/marcas desde Fase 3; no adelanta cálculos de rentabilidad ni reportes.

### 5.12 Configuración

**RF-CON-01** Nombre del negocio, logo, teléfono, correo, moneda.  
**RF-CON-02** Porcentaje habitual de adelanto y formato de número de pedido.  
**RF-CON-03** Valor/hora y otros parámetros de costeo.  
**RF-CON-04** Stock mínimo por material.

**RF-CON-05 — Fase 2 / D-18** Configuración inicial de caffi crochet según DECISIONS.md. Solo Administrador modifica configuración general y financiera. Productos y futuros pedidos en CRC; costo de materiales en CRC/USD con equivalente CRC usando venta de referencia del BCCR. Persistir la última tasa obtenida para usarla si falla la fuente, mostrando fecha y procedencia. Costo pendiente cuando Colaborador registra material; solo Administrador completa/consulta costos. Fase 2 no registra gastos, pedidos ni movimientos de inventario.

**RF-CON-06 — Tipo de cambio aprobado e historia** SIGCA puede consultar la tasa mediante el proveedor público V1 actualmente implementado, tipodecambio.paginasweb.cr (referencia BCCR), sin secretos adicionales. Conservar la última tasa válida ante fallos. Todo futuro dato histórico dependiente de una conversión conserva la tasa aplicada originalmente, importe y moneda originales; no se recalcula con tasas futuras ni al cambiar proveedor. En Fase 2 el equivalente CRC del costo actual es informativo; no se crean operaciones históricas de fases posteriores.

### 5.13 Reportes

- Ventas por período.
- Ingresos.
- Gastos y categorías.
- Ganancias y margen.
- Pedidos por estado.
- Saldos pendientes.
- Horas por período/pedido/producto.
- Rentabilidad por producto/proyecto.
- Inventario y stock bajo.
- Los reportes principales de V1 deben exportarse tanto a Excel como a PDF, respetando permisos de consulta.

### 5.14 Auditoría

**RF-AUD-01** Registrar acciones relevantes.  
**RF-AUD-02** Como mínimo: creación/modificación de pedidos, pagos, anulaciones, gastos, ajustes de inventario, cambios de configuración.  
**RF-AUD-03** Guardar usuario, fecha/hora, acción y registro afectado.

**RF-AUD-04** Infraestructura disponible desde la primera operación trazable, aunque la interfaz se implemente después. Historial no editable por usuarios ordinarios. Colaborador no consulta auditoría.

## 6. Reglas de negocio

**RF-FIN-01 — Precisión monetaria (D-19/D-20)** Todos los importes monetarios se almacenan con numeric/decimal, nunca float. Precios/importes y porcentajes máximo 2 decimales; presentación y finales a 2 decimales. UI/API rechazan mayor escala, con garantía equivalente en BD sin redondeo silencioso de entradas inválidas. Cantidad de productos vendidos entera positiva; no modificar cantidades decimales de materiales. Redondear líneas, sumar para subtotal y aplicar descuento general para total final. D-21: ROUND HALF UP a 2 decimales en líneas, total final, deposit_required_amount y equivalente monetario de conversiones; usar tasa completa sin redondearla previamente. Mismo contrato en servidor/BD; no solo JavaScript. Las tasas de conversión no son importes: conservar precisión original. Fase 2 cerrada; esta actualización no modifica código, datos ni historia existentes.

- Saldo pendiente = total del pedido - suma de pagos válidos.
- Adelanto configurable; 50 % inicial habitual.
- Ingreso significa dinero efectivamente recibido.
- Diferenciar envío pagado por cliente vs. asumido por negocio.
- Horas asociadas a pedido/proyecto.
- Valor por hora configurable.
- Costo real incluye componentes aplicables.
- Movimientos de inventario actualizan existencias.
- Estado productivo y financiero se manejan por separado.
- Registros financieros/históricos deben anularse o desactivarse cuando corresponda.
- Montos negativos no permitidos salvo operación explícita y controlada.
- Cada pedido conserva identificador único y estable.

**RF-FIN-02 — Cronología empresarial definitiva (D-21)**

America/Costa_Rica determina el día empresarial. created_at refleja el momento real de registro y no se modifica para simular históricos. Fecha efectiva anterior a hoy requiere Admin, salvo timestamps internos automáticos; no se admiten fechas efectivas futuras, excepto requested_delivery_date. Conservar fechas de filas existentes al editar campos permitidos no equivale a registrar un nuevo histórico.

| Campo | Validación |
|---|---|
| order_date | No futura; normal = hoy; fecha histórica solo Admin |
| requested_delivery_date | >= order_date; puede ser futura o pasada; no necesita ser posterior a confirmed_at; atraso según reglas vigentes |
| confirmed_at | No futura; fecha local >= order_date; solo Admin establece/corrige histórico; respetar año del consecutivo sin renumerar |
| payment_date | No futura; >= confirmed_at; admite cobros posteriores a entrega; Colaborador registra hoy, histórico solo Admin |
| delivered_at | No futura; >= confirmed_at; solo con estado Entregado; reapertura/reentrega RF-PED-19; histórico solo Admin |
| income_date | No futura; manual_income exclusivo Admin, incluidos históricos |
| expense_date | No futura; Colaborador hoy, histórico solo Admin; puede anteceder a confirmación aunque vinculada a pedido; determina tasa de USD |

Servidor/BD garantizan estas reglas y revalidan coherencia al corregir fechas; no depender de HTML ni del reloj/zona del navegador. No cambiar timestamps de auditoría para representar fechas comerciales.

## 7. Ejemplo de cálculo

Pedido: ₡35.000  
Adelanto 50 %: ₡17.500  
Saldo: ₡17.500  
Materiales: ₡6.000  
Empaque: ₡1.000  
Impresiones: ₡500  
Tiempo: 6 h 30 min  
Valor/hora: ₡3.000  
Mano de obra: ₡19.500  
Costo total: ₡27.000  
Ganancia: ₡8.000  
Margen aproximado: 22,86 %  
Ganancia por hora aproximada: ₡1.230,77

## 8. Seguridad

- RLS en todas las tablas empresariales; vistas de reportes respetan también las políticas de acceso.
- Usuario anónimo no consulta, modifica ni elimina datos empresariales.
- `service_role` nunca en frontend.
- Secretos en variables de entorno.
- Contraseñas gestionadas por Supabase Auth.
- Credenciales SMTP nunca en frontend/repositorio público.
- Validación de formularios.
- Producción mediante HTTPS.
- Storage privado por defecto; fotografías, referencias y comprobantes accedidos por mecanismos autorizados. Comprobantes nunca públicos.
- Bloquear usuarios inactivos aunque conserven una sesión anterior; no confiar exclusivamente en ocultar pantallas o en roles desactualizados.

## 9. Requerimientos no funcionales

**RNF-001** Usabilidad sencilla e intuitiva.  
**RNF-002** 100 % responsive, misma capacidad funcional.  
**RNF-003** Cálculos automáticos.  
**RNF-004** Mantener historial.  
**RNF-005** Integridad de datos.  
**RNF-006** Acceso por Internet sujeto a disponibilidad de servicios.  
**RNF-007** Rendimiento fluido para volumen de emprendimiento pequeño.  
**RNF-008** Documentar respaldo/recuperación antes de producción.  
**RNF-009** Exportación de reportes principales V1 tanto a Excel como a PDF, con autorización.

**RNF-010** Parámetros frecuentes configurables, no hardcodeados.  
**RNF-011** Mobile-first.  
**RNF-012** Reflujo desde aproximadamente 320 px.  
**RNF-013** Interacción táctil, no depender de hover.  
**RNF-014** Componentes adaptativos.  
**RNF-015** Pruebas responsive en celular/tablet/escritorio y orientaciones cuando corresponda.

## 10. Despliegue

- Vercel con URL pública protegida por autenticación.
- Variables de entorno fuera del repositorio.
- Exponer al cliente solo variables públicas estrictamente necesarias.
- Secretos privilegiados solo en servidor.
- Configurar correctamente URLs de autenticación para desarrollo y producción.
- Mantener separación desarrollo/pruebas vs. producción cuando sea posible.

## 11. Flujo de recuperación de contraseña

1. Usuario selecciona “¿Olvidaste tu contraseña?”.
2. Ingresa correo.
3. Supabase Auth valida y genera enlace.
4. Google SMTP envía correo.
5. Usuario abre enlace.
6. Ingresa nueva contraseña y confirmación.
7. Sistema valida, actualiza y confirma.
8. Usuario vuelve al login.

## 12. Resultado esperado

La preparación documental D-19/D-20/D-21 quedó confirmada en f0dfc9b; B3-01 a B3-10 y C3-01 a C3-03 están resueltos. La autorización posterior permite únicamente 3A: Cotización, líneas, snapshots, importes, fechas, alertas, imágenes privadas y cancelación motivada terminal. Una Cotización puede guardarse sin líneas y con total cero; la autorización de cero y el requisito de línea activa se aplicarán al confirmar en 3B. No existen pagos cero ni confirmación parcial en 3A. Referencias: JPEG/PNG/WebP de hasta 5 MB y 25 megapíxeles, sin animación, recodificadas y privadas; versiones previas conservadas. Búsqueda por cliente histórico/observaciones y filtros Cotización/Cancelado/Todos. La matriz de verificación real está en PHASE3A_VERIFICATION.md. Subfases 3B y siguientes requieren autorización expresa.

Una sola aplicación web segura y 100 % responsive, con misma capacidad funcional desde celular, tablet y computadora, autenticación, recuperación por correo, datos centralizados en Supabase y despliegue en Vercel.

Al finalizar la primera versión funcional, la persona administradora debe conocer con claridad pedidos, avance, pagos, saldos, ingresos, gastos, inventario, horas, costo, margen y ganancia real.

## Autorización vigente — Fase 3B

3A aprobada y cerrada para DEV en 9a73fcd. El usuario autoriza únicamente 3B: confirmación/consecutivo anual/adelanto histórico, total cero autorizado, ciclo productivo con retrocesos, pagos/anulaciones, saldo derivado, cancelación y auditoría según D-19/D-20/D-21. Esta autorización sustituye las menciones anteriores que limitaban la implementación a 3A; no modifica decisiones funcionales. No autoriza 3C/3D/3E ni fases posteriores. A51 pendiente antes de producción, sin bloquear DEV.

Excepción técnica expresa: sustituir únicamente las ocho CHECK de orders enumeradas en PHASE3B_VERIFICATION.md, con DROP CONSTRAINT ... RESTRICT y nuevas restricciones validadas en una misma transacción. Prohibición general de DROP, TRUNCATE, reset y borrados destructivos permanece. Ningún dato inválido se corrige automáticamente. Evidencia de avance y separación local/simulada/DEV en PHASE3B_VERIFICATION.md.

Excepción técnica adicional expresamente autorizada y aplicada en 20260924032507: sustituir únicamente orders_3b_zero_time_check con RESTRICT y validación en la misma transacción. Corrige ZT-01 sin modificar datos ni decisiones funcionales; conserva la autorización original de cero al corregir confirmed_at. La prohibición general de DROP continúa vigente. Evidencia en PHASE3B_VERIFICATION.md.

## Autorización vigente — Fase 3C

Fase 3B aprobada y cerrada para desarrollo. Se autoriza exclusivamente Ingresos manuales (D-02/D-20/D-21): ingresos independientes de pedidos, solo Admin activo, CRC positivo con máximo dos decimales, fecha efectiva actual/histórica no futura y creación real. Registro inmutable; corrección mediante anulación motivada y nuevo registro. No se autoriza edición de descripción/notas. Clasificaciones existentes: product_sale, cards, stickers, other; sin catálogo nuevo. Sin vínculo ni duplicación de payments, sin reportes, gastos ni Fases 3D/3E. A51 continúa pendiente para producción; aislamiento de order_counters aceptado sin nuevos grants/policies.

Concreción técnica 3C: alta/anulación por RPC transaccionales con identidad auth.uid() y perfil Admin activo bloqueado durante escritura; RLS administrativa y ausencia de DML directo. UUID de solicitud estable para detectar reintentos duplicados (HTTP 409). Vista security_invoker transporta numeric como texto. Campos opcionales documentados income_type/payment_method/description conservan NULL; límites técnicos de descripción 3000 y motivo 1000 caracteres. Marca histórica calculada por fecha empresarial America/Costa_Rica. Listado paginado con búsqueda en descripción y filtros de estado/clasificación, sin agregados contables. Historial de creación/anulación solo Admin. Evidencia y estado de ejecución en PHASE3C_VERIFICATION.md.

## D-20 — Aclaración aprobada para Fase 3D: tasa operativa e histórica

Para gastos USD con expense_date en la fecha empresarial actual (America/Costa_Rica), intentar obtener/usar la tasa válida de hoy mediante el proveedor aprobado. Si falla o devuelve datos inválidos, usar automáticamente la última tasa válida persistida, con su fecha/procedencia reales y advertencia visible cuando sea anterior. Colaborador puede usar este fallback, pero nunca elegir, introducir ni modificar tasas. Si no existe ninguna tasa válida previa, bloquear el gasto USD.

Para gastos históricos, usar exclusivamente la referencia correspondiente a expense_date. Si está en exchange_rates, utilizarla. Si falta, bloquear el registro normal; solo Admin puede aportar la tasa histórica faltante, con motivo, actor, timestamp y auditoría. No aplicar fallback de otra fecha a un histórico. Persistir original USD, moneda, tasa completa, fecha real, fuente y equivalente CRC HALF UP a dos decimales; actualizaciones posteriores de exchange_rates nunca recalculan gastos guardados. Esta aclaración preserva proveedor y decisiones D-18/D-20/D-21.

## Autorización vigente — Fase 3D

3C cerrada en a16cf3d. Autorizados únicamente expense_categories, expenses, expense_files y comprobantes privados, CRC/USD, permisos por autor/rol, corrección no financiera, anulación y auditoría. Colaborador solo edita descripción/notas/comprobantes propios de gastos válidos: category_id, proveedor, método, importes, moneda, fechas y vínculos no pertenecen a esa lista. Las correcciones financieras se realizan mediante anulación Admin y nueva alta; no reescribir historia. No 3E, inventario, cronómetro, envíos, costeo ni reportes. A51 pendiente de producción; order_counters mantiene su aislamiento intencional.

Concreción técnica de comprobantes según sección 19 de DECISIONS: reutilizar imágenes JPEG/PNG/WebP de hasta 5 MiB y 25 MP, sin animación, validar bytes/MIME y recodificar WebP. Bucket expense-receipts privado, rutas UUID y versiones conservadas; descargas autenticadas con RLS por gasto padre, sin URL pública ni caché compartida. La admisión de otros formatos no se presupone. Ningún archivo se elimina automáticamente tras un fallo.

## D-20 — Reclasificación administrativa aprobada (cierre de criterio 10, 3D)

Admin activo puede reclasificar un gasto `valid` mediante operación explícita con motivo obligatorio de 1–1000 caracteres. La categoría destino debe existir, estar activa y ser distinta de la actual. Colaborador no puede reclasificar. Gasto `voided`, revisión obsoleta y UPDATE directo del cliente se rechazan. RPC transaccional con bloqueo de gasto y control de revisión; evento `expense.category_changed` conserva before/after, actor, timestamp y motivo.

Solo cambia category_id y metadatos técnicos de actualización/revisión. Se conservan monto, moneda, tasa y su fecha/procedencia/evidencia, equivalente CRC, expense_date, pedido, línea, creador, created_at y comprobantes. No se recalcula una tasa ni se anula el gasto. Una categoría desactivada posteriormente conserva sus referencias históricas. Para futuros reportes se utilizará la categoría vigente corregida; la auditoría conserva todas las reclasificaciones. Esta decisión completa D-20: clasificación corregible solo por Admin, campos financieros inmutables. No autoriza reportes ni Fase 3E.


## D-22 — Requisitos aprobados de Fase 4 (2026-10-02)

Esta sección complementa, sin reescribir, D-01 a D-21. Las resoluciones completas B4-01 a B4-14 están en DECISIONS.md, sección D-22. Fase 3 está cerrada para desarrollo; ahora solo se autoriza documentación y preflight técnico de 4A, no implementación.

### Inventario, compras y consumo — B4-01 a B4-07

- **RF-INV-07 — Valoración:** promedio ponderado móvil, sin FIFO ni selección de lotes. Entradas valoradas actualizan promedio; salida normal conserva promedio restante; consumo congela el vigente. Al agotarse stock, la siguiente entrada establece el nuevo promedio, sin reinterpretar historia. Devolución usa costo original del consumo y participa en el nuevo promedio. Reconstrucción desde movimientos/snapshots.
- **RF-INV-08 — Unidad y precisión:** una unidad base por material, sin presentaciones convertibles. Registrar equivalencia física antes de persistir. Cantidades positivas numeric hasta cuatro decimales, incluso unidades fraccionarias; nunca float. Unidad bloqueada para edición ordinaria desde el primer movimiento. Costos unitarios derivados hasta ocho decimales internos; importes finales HALF UP a dos. Conversión administrativa de unidad fuera de V1.
- **RF-INV-09 — Entradas:** cantidad base, importe original total, CRC/USD, tasa histórica cuando corresponda, equivalente CRC, costo derivado total_crc/cantidad, fecha efectiva, actor y procedencia. No obtener costo histórico automáticamente de material_costs. Saldo inicial solo Admin, con valoración, moneda/tasa, fecha y motivo; no stock sin valoración ni cero supuesto. Catálogo con costo pendiente permitido; cada entrada debe aportar su propia valoración.
- **RF-INV-10 — Compra/gasto:** vínculo opcional con expense_id, factura con varios materiales posible. Ninguna compra crea gasto ni gasto crea stock automáticamente. Anular gasto no revierte inventario; corregir inventario no anula gasto. Operaciones separadas explícitas, vínculo e identidad preservados. Fase 5 no suma compra y consumo del mismo material como dos costos.
- **RF-INV-11 — Historia:** movimientos inmutables. Compensaciones vinculadas, nunca edición de cantidad/costo. Devolución parcial con consumo original obligatorio y acumulado no superior a cantidad neta consumida; costo exactamente original. Admin revierte completamente entrada sin dependencias posteriores, con motivo; si hay posteriores, ajuste compensatorio actual auditado sin recalcular historia. Sin devolución a proveedor.
- **RF-INV-12 — Roles:** Admin compras/entradas, saldo inicial, ajustes, reversiones, devoluciones, costos e historial completo. Colaborador solo stock/alertas, consumo ordinario de pedidos, devolución vinculada autorizada e historial operativo sin costos. No entradas valoradas, ajustes, reversiones administrativas ni captura/lectura de costos, moneda o tasa para Colaborador. Inactivo/anónimo sin acceso.
- **RF-INV-13 — Consumo:** order_id obligatorio; order_item_id opcional del mismo pedido. Salida sin pedido es tipo explícito como ajuste negativo Admin, no consumo. Colaborador consume solo in_production/ready; sin consumo ordinario en quote/confirmed/delivered/cancelled. Admin hace correcciones/devoluciones posteriores con motivo/auditoría; Cancelado no admite nuevo consumo. Material inactivo con stock positivo puede consumirse, pero no comprarse/recibirse ordinariamente. Históricos solo Admin sin anteponerse al orden consolidado que obligaría a revalorar. product_materials no descuenta stock automáticamente.

### Horas — B4-08 a B4-11

- **RF-HOR-13 — Trabajadores:** varios usuarios simultáneos en un pedido; una sesión running/paused global por usuario. Colaborador consulta trabajador, actividad, inicio, pausas, fin y duración del pedido, nunca tarifa/costo. Admin puede pausar/finalizar sesión ajena activa con motivo y auditoría.
- **RF-HOR-14 — Producción:** iniciar/reanudar solo in_production. Cualquier sesión running/paused bloquea paso a Listo, cancelación y retroceso a Confirmado; primero cierre explícito. Inactivar trabajador conserva tiempo y exige cierre Admin motivado de sesión abierta; no cierre ni ajuste silencioso.
- **RF-HOR-15 — Pausa/red:** finalizar desde paused cierra y descuenta pausa abierta. Sin conexión, acción que no llega al servidor no confirmada: indicar error, reconstruir desde Supabase al reconectar. No timestamps retroactivos silenciosos del cliente. Sin autocierre ni corte de sesiones olvidadas; Admin finaliza/corrige con motivo/auditoría.
- **RF-HOR-16 — Correcciones:** timestamps exactos, duración neta en segundos enteros, no redondeo por sesión a minutos; futuras horas = segundos/3600 con decimal. No solapamiento de sesiones del mismo usuario, tampoco tras corrección. Solo Admin corrige sesión cerrada, inicio/fin/pausas, motivo y before/after, validando intervalos; sin UPDATE directo y sin cambiar tarifa histórica durante corrección temporal. Alta manual histórica solo Admin con intervalo, tarifa explícita y motivo. Sesión actual exige tarifa válida en Configuración; ausencia bloquea inicio, sin exponer importe a Colaborador.

### Envíos — B4-12 a B4-14

- **RF-ENV-06 — Ciclo:** shipping/personal_delivery: pending → preparing → shipped → delivered. Pickup: pending → preparing → delivered, sin shipped. Crear desde Confirmado en adelante; shipped solo pedido ready; entrega del envío/retiro requiere pedido ready/delivered. No transición automática del pedido. Ambos roles avanzan; retrocesos/correcciones Admin con motivo/auditoría. Tipo/método editable en pending/preparing; después de shipped exige retroceso Admin explícito a preparing.
- **RF-ENV-07 — Cancelación:** cancelled terminal, solo Admin con motivo, cuando pedido se cancela o envío definitivamente no se realiza. Mantener un registro por pedido; no cancelar/recrear para cambiar envío a retiro antes de despacho, editar el mismo.
- **RF-ENV-08 — Dirección/fechas:** snapshot de dirección al crear, corregible pending/preparing, congelado al despachar. Dirección obligatoria shipping/personal_delivery; transportista obligatorio shipping antes de shipped, guía opcional. Personal_delivery no exige transportista externo/guía. Pickup no exige dirección, transportista, guía ni shipped_at. Persistir shipped_at/delivered_at no futuros; shipping/personal_delivery: entrega >= despacho >= confirmación; pickup: entrega >= confirmación. Históricos/corrección de fechas Admin con motivo. Fecha solicitada sigue alerta, no bloqueo.
- **RF-ENV-09 — Costo:** efectivo, solo CRC; Colaborador no lee ni modifica costo. Admin registra/corrige por operación controlada y motivo/auditoría cuando corresponde. Pagador business/customer_direct (precisa el anterior client). Customer_direct no crea gasto propio, payment ni cambia total del pedido. Business con costo usa expenses como fuente financiera oficial; vínculo operativo expense_id, sin doble costo y sin gasto automático. Admin vincula gasto existente o lo registra explícitamente en Gastos. Cobro al cliente solo mediante línea comercial del pedido conforme a 3B, nunca campo de cobro ni modificación silenciosa desde envío.

Orden aprobado: 4A → 4B → 4C → 4D → 4E auditoría/cierre. Diseño, permisos y trazabilidad se aplican desde cada subfase. No se anticipan rentabilidad/reportes. Propuestas y precisiones de 4A: [PHASE4A_PREFLIGHT.md](PHASE4A_PREFLIGHT.md).


## D-22 — Concreciones finales P4A y autorización exclusiva 4A

P4A-01/02/03 resueltas (texto íntegro en DECISIONS.md). Cantidad hasta 4 decimales; costos/promedio internos hasta 8 con HALF UP; importes de entrada/finales hasta 2; solo numeric/decimal. Mantener valor interno CRC hasta 8 decimales como base: valor_nuevo = valor_anterior + total_CRC_entrada; cantidad_nueva = cantidad_anterior + cantidad_entrada; promedio_nuevo = HALF_UP(valor_nuevo/cantidad_nueva,8). No reconstruir valor multiplicando promedio redondeado por cantidad. Costo unitario entrada = HALF_UP(total_CRC/cantidad,8). Residuo privado = total_CRC - cantidad × costo_unitario; evidencia decimal, nunca gasto/ingreso/movimiento ni cambio del original. Rechazar costo positivo que colapse a cero a ocho decimales.

Compra/saldo inicial: cantidad, total original, equivalente CRC y costo unitario estrictamente positivos; cero explícito/implícito y negativos prohibidos. Sin entradas gratuitas en V1. USD reutiliza exactamente contrato de gastos: referencia actual o fallback válido fechado/advertido; sin referencia previa se bloquea; histórico exige tasa exacta o aporte Admin con motivo/actor/timestamp/procedencia inequívoca. Snapshot completo inmutable; catálogo/tasa futura no recalculan historia.

Saldo inicial Admin/motivo, solo si no existe ningún movimiento previo del material; una sola operación inicial. Congelar unidad en servidor/BD; multilínea atómica con bloqueos determinísticos, revisión y UUID estable, sin actualizaciones perdidas. Separar costos de historial operativo. Auditoría completa y vínculo opcional expenses sin automatismos. Alerta stock <= mínimo derivada.

Tras commit documental se autoriza exclusivamente implementar 4A y sus pruebas locales/simuladas/DEV reales, sin 4B–4E ni tag final. Esquema actualizado en PHASE4A_PREFLIGHT.md; evidencia de ejecución se registrará en PHASE4A_VERIFICATION.md. No cambiar D-01 a D-21 ni historia.

## D-23 — Requisitos 4B resueltos; implementación pendiente

El texto íntegro de B4B-01 a B4B-07 está en DECISIONS.md D-23. Prevalece sobre RF-INV-07/11 en el promedio restante y en el valor de devolución; las secciones D-22 se conservan como historia documental.

- **RF-INV-14 — Consumo proporcional:** cantidad q positiva hasta 4 decimales, q <= Q; snapshot A previo hasta 8. Si q=Q, D=V y Q'=V'=0. Si q<Q, D=HALF_UP(V*q/Q,8), Q'=Q-q, V'=V-D, A'=HALF_UP(V'/Q',8). Rechazar D<=0 o D>=V si queda cantidad. Evidencia privada allocation_delta=D-q*A; no ingreso/gasto/movimiento. D es costo total autoritativo para futuras agregaciones, no q*A.
- **RF-INV-15 — Devolución valorada:** origen obligatorio; q0/D0 originales, qr/Vr acumulados y r nueva cantidad. Si r=q0-qr, R=D0-Vr; si parcial, R=HALF_UP((D0-Vr)*r/(q0-qr),8). Q'=Q+r, V'=V+R, A'=HALF_UP(V'/Q',8). Conservar snapshot original y return_allocation_delta=R-r*A_original. Bloquear origen y revalidar acumulados; nunca devolver más cantidad que la original ni reescribirla.
- **RF-INV-16 — Subcentavos:** delta interno hasta 8 decimales, rechazar positivo que colapse a cero. Presentación final a 2; Admin distingue valores menores a CRC 0,01; Colaborador no recibe costos. Agregar deltas internos antes de redondear resultado final. quote_money y contratos anteriores no cambian.
- **RF-INV-17 — Ajustes Admin:** motivo/auditoría siempre. Negativo utiliza salida proporcional y stock disponible, sin pedido obligatorio. Positivo con Q>0: R=HALF_UP(V*q/Q,8), Q'=Q+q, V'=V+R; sin moneda/tasa/costo nuevos. Con Q=0 exige valoración positiva explícita y evidencia CRC/USD del contrato 4A. Sin ajustes de valor sin cantidad ni revaluaciones contables.
- **RF-INV-18 — Correcciones:** cantidad mediante devolución/compensación y, si corresponde, consumo nuevo a valoración vigente; posible transacción conjunta Admin. En confirmed/delivered/cancelled solo corrección vinculada con motivo, no consumo arbitrario. Atribución pedido/línea se corrige en evidencia separada con before/after, actor, fecha, motivo y revisión; no devuelve/reconsume ni modifica movimiento original. Destino confirmado alguna vez; línea del destino, incluso inactiva para preservar historia.
- **RF-INV-19 — Reversión:** unidad mínima línea de recepción sin movimientos posteriores dependientes del mismo material; compensación restaura exactamente cantidad/valor/promedio previos. Reversión multilínea opcional atómica: todas o ninguna. Si existen dependencias, ajuste actual; sin reconstrucción pasada, eliminación ni devolución a proveedor.
- **RF-INV-20 — Operación por rol:** consumo ordinario Admin/Colaborador solo in_production/ready, pedido obligatorio y línea opcional activa del mismo pedido. Colaborador devuelve cualquier consumo operativo accesible, no solo propio, en esos estados, motivo obligatorio y sin costos en request/response/UI. Admin devolución/corrección posterior motivada. Material inactivo admite consumo con stock y devolución ligada, no compra ordinaria. Inactivo/anónimo sin acceso.
- **RF-INV-21 — Cronología:** Colaborador usa hora servidor sin backdating. Admin histórica no futura, >= confirmed_at del pedido y >= last_effective_at del material. Mismo instante ordenado por material_sequence. Devolución/corrección >= instante origen y secuencia consolidada. No insertar antes de historia valorada. Referencias históricas sobreviven desactivación de líneas. Receta no genera consumos.

Sin gastos automáticos, rentabilidad, cronómetro ni envíos. Preflight técnico y autorización limitada pendiente en [PHASE4B_PREFLIGHT.md](PHASE4B_PREFLIGHT.md).

### Aclaración matemática D-23 — precisión en devoluciones parciales

Con q_rem=q0-qr y v_rem=D0-Vr: si r<q_rem, R=HALF_UP(v_rem*r/q_rem,8) y debe cumplirse 0<R<v_rem. Rechazar R<=0 o R>=v_rem por precisión insuficiente; nunca dejar cantidad retornable positiva con valor retornable cero. Si r=q_rem, R=v_rem exacto. No es una nueva política de valoración: conserva D-23, precisión e historia. Ejemplo q_rem=2,v_rem=0.00000001: devolver 1 se rechaza y devolver 2 juntas se permite. Pruebas obligatorias de ambos límites, total directa, parciales válidas/final exacta y concurrencia alrededor del límite.

Autorizada implementación exclusivamente 4B después del checkpoint 06cfacd, con los seis CHECK y tres NOT NULL exactos del preflight y adaptación exclusiva de inventory_receipt_complete(). No otras excepciones DROP ni avance 4C/4D/4E ni tag final.


### Implementación efectiva 4B (2026-10-03)

D-23 y su aclaración de precisión están implementadas exclusivamente para consumos, devoluciones y correcciones. Se reutilizan diario/costos/proyecciones 4A; evidencia aditiva de atribución y ajustes sin stock, RPC transaccional inventory_operation, vistas operativas sin costos y vista financiera Admin. Consumo/devolución proporcionales a 8 decimales, final exacto, movimientos inmutables, revisión e idempotencia, lock compartido con pedidos 3B y auditoría atómica. No cambia ninguna política de valoración aprobada.

Migraciones nuevas 20261003040656, 20261003042715 y 20261003092616 aplicadas solo a SIGCA DEV; 22 locales/remotas coincidentes. Se ejercieron únicamente las excepciones de seis CHECK y tres NOT NULL autorizadas; la función 4A inventory_receipt_complete conserva contrato con comparación nullable. Detalle de objetos, permisos, pruebas locales/DEV/inducidas y limitaciones en [PHASE4B_VERIFICATION.md](PHASE4B_VERIFICATION.md). Pantalla de operaciones desde inventario/pedido, historial paginado y evidencia de atribuciones. Sin nuevas dependencias, variables, buckets ni cambios de Auth. A51 permanece pendiente para producción. No implementa 4C/4D/4E ni crea tag final.

## D-24 — Requisitos definitivos de Control de horas

Complementa RF-HOR-01/16 sin reescribir decisiones anteriores. Duración exacta desde timestamps y pausas; aplicar FLOOR una sola vez al neto para obtener segundos enteros no negativos. Sesiones terminadas de cero segundos se conservan. Sin HALF UP temporal.

Tarifa CRC numeric/decimal estrictamente positiva, máximo dos decimales; settings.hourly_rate puede permanecer NULL y bloquear Play. Snapshot inmutable al iniciar, incluso si cambia Configuración. Histórica manual requiere tarifa explícita; nunca asumir la actual.

Históricos: Admin activo, sesión finished, trabajador incluso inactivo, pedido alguna vez confirmado, línea opcional del mismo pedido incluso inactiva; inicio >= confirmed_at, fin > inicio, fechas no futuras, sin solapamientos [inicio,fin). Si Delivered, fin <= delivered_at vigente; si Cancelled, fin <= cancelled_at autoritativo. No reconstruir estados antiguos minuto a minuto. created_at real.

Correcciones: Admin activo, sesión finished, motivo, revisión, before/after completo y auditoría; fila vigente corregida mediante RPC, sin sistema de versiones relacionales. Permite inicio/fin/pausas (agregar/corregir/eliminar intervalos), actividad y atribución pedido/línea. Nunca cambia trabajador ni tarifa. Atribución sola no cambia tiempos/duración. Revalidar cronología, pausas y solapamientos; recalcular duración cuando corresponda. No DML directo ni borrar auditoría. Fecha del pedido incompatible con sesiones existentes debe rechazarse; nunca ajustar sesiones automáticamente.

Unicidad global running/paused por trabajador, varios trabajadores por pedido, máximo una pausa abierta. Inicio/reanudación solo in_production. Admin pausa/finaliza ajenas con motivo; trabajador inactivo no opera y requiere cierre Admin explícito. Sesiones abiertas bloquean salida de producción a ready, cancelación y retroceso a confirmed. Sin autocierre. Al finalizar paused, cerrar pausa y sesión con el mismo instante servidor. Reconectar/volver/cambiar dispositivo resincroniza; no aceptar tiempo del navegador.

Colaborador consulta historial operativo de todos los trabajadores del pedido, sin tarifa/costo/evidencia financiera. Estados UI loading, vacío, error, conflicto, sin tarifa y desconexión; controles e indicador global accesibles en 320/375/768/1024/1440. No costeo/rentabilidad ni Fase 4D/4E.


## D-22 — Precisiones aprobadas de envíos y autorización 4D/4E (2026-10-14)

Fase 4C aprobada y cerrada en fb44ed7, tag v0.10-phase4c. Autorizadas implementación y auditoría final 4D, seguidas por auditoría integral 4E cuando no existan pendientes funcionales; no Fase 5.

Un shipment admite como máximo un expense_id vigente: gasto válido en CRC del mismo pedido, exclusivo frente a otros shipments y compras/recepciones. Vínculo, desvínculo y sustitución solo Admin activo con motivo, revisión y auditoría. No crear/modificar gastos automáticamente. La anulación posterior conserva el vínculo histórico y muestra «gasto anulado»; reemplazo explícito Admin no modifica costo operativo histórico ni otros datos del envío. Expenses sigue siendo la fuente financiera oficial; no sumar nuevamente el snapshot operativo.

Retrocesos Admin con motivo, un paso: shipping/personal_delivery delivered → shipped → preparing → pending; pickup delivered → preparing → pending. Limpiar delivered_at al salir de delivered y shipped_at al salir de shipped; valores previos permanecen auditados, reavance usa nuevos instantes efectivos. Cancelación Admin desde pending/preparing/shipped, nunca directamente desde delivered; cancelled terminal sin segundo envío. Cancelar conserva shipped_at si existía, no borra hechos reales.

Se mantienen D-22: dirección snapshot editable pending/preparing y congelada tras despacho, shipping exige transportista, guía opcional, cronología efectiva no futura >= confirmed_at, shipped solo pedido ready y delivered solo ready/delivered. No operaciones ordinarias sobre pedido cancelled. Cambios de envío nunca alteran pedido/pagos/inventario/horas; entrega de pedido únicamente acción independiente 3B. Costos CRC exclusivos Admin; customer_direct no crea gasto/payment ni cambia total.

Implementación técnica prevista: shipments operativo, shipment_finances privado por RLS Admin y shipment_requests para idempotencia. RPC transaccional y auditoría before/after; perfil → solicitud → pedido → shipment → gasto/advisory de asociación. Trigger aditivo en inventory_receipt_expenses coordina exclusión con shipment sin sustituir funciones aplicadas. No buckets nuevos ni comprobantes inferidos. No DROP/TRUNCATE/reset ni modificaciones de migraciones previas.


## Cierre integral de Fase 4 — 2026-10-15

Autorización acelerada completada: 4C cerrada en `fb44ed7` / `v0.10-phase4c`; 4D implementada y auditada; 4E verifica integración sin añadir reglas funcionales. Matrices: [PHASE4D_VERIFICATION.md](PHASE4D_VERIFICATION.md) (20 criterios completos) y [PHASE4E_VERIFICATION.md](PHASE4E_VERIFICATION.md) (14 completos), ambas sin parciales ni pendientes funcionales DEV. 27 migraciones locales/DEV equivalentes y dry-run vacío. Los costos permanecen privados; envío y entrega de pedido son operaciones separadas, sin generación automática de gastos ni duplicación financiera.

A51 sigue pendiente obligatorio antes de producción; `order_counters` conserva aislamiento intencional; 48 INFO Performance finales y cinco avisos altos de tooling se documentan sin eliminar índices ni degradar dependencias. La tarifa empresarial puede permanecer NULL. No se implementa Fase 5.


## Fase 5 autorizada — D-25

Implementación y auditoría conjunta de costeo/rentabilidad por pedido y línea, solo Admin activo. D-25 en DECISIONS.md contiene la autorización íntegra y resuelve los pendientes anteriores de imputación; sin Fase 6. Fuentes: consumo neto con valor interno histórico y atribución corregida, sesiones vigentes/tarifa histórica/segundos consolidados y gastos válidos del pedido. Excluir gastos asociados a adquisición de inventario, recetas, compras, payments, manual_income y snapshot de costo de shipment. No duplicar versión previa de sesiones ni devoluciones como costo positivo. Correcciones legítimas posteriores actualizan resultado realizado sin cierre contable artificial.

Ingresos = total comercial, nunca cobros. Confirmed/in_production/ready provisional; delivered realizado; quote sin resultado realizado; cancelled conserva costos sin venta activa/realizada. Margen NULL si ingreso cero; costo/utilidad negativos cuando matemáticamente corresponda. Costos compartidos proporcionales al ingreso de línea; con ingreso cero permanecen no asignados. Numeric/decimal, HALF UP monetario; componentes y líneas reconcilian exactamente. Datos faltantes se identifican, nunca se suponen cero.

RF-COS-08: estimated_minutes_snapshot por unidad en order_items, capturado al confirmar y para nuevas líneas legítimas posteriores. NULL para catálogo sin estimación/personalizados; sin backfill de confirmados previos. Total estimado usa cantidad vigente. Snapshot inmutable y auditable, separado de vista previa de cotización. Comparación con tiempo real atribuido a la línea, sin repartir horas compartidas como si fueran directas.

Diseño técnico: consultas derivadas autorizadas, sin profit persistido ni materialización. Migración nueva aditiva, ninguna edición de migraciones aplicadas. Triggers aditivos para capturar estimación dentro de la transacción de confirmación/alta; conservar firma y semántica financiera de las RPC existentes. API sin números binarios para cálculos monetarios, importes serializados como texto. Validación local antes de dry-run/aplicación exclusivamente a SIGCA DEV; evidencia final en PHASE5_VERIFICATION.md.

## D-26 — Fase 6: Dashboard, reportes y exportaciones

Autorizada implementación, pruebas y auditoría conjunta; no Fase 7. Dashboard Admin separa ventas realizadas (delivered_at), comprometidas (confirmed_at), caja (payment_date/income_date/expense_date) y rentabilidad exclusivamente Fase 5. Colaborador recibe únicamente operación, sin agregados financieros. R1 ventas/pedidos, R2 pagos/saldos, R3 fuentes financieras, R4 rentabilidad, R5 inventario, R6 productividad, R7 envíos y R8 auditoría Admin de solo lectura. Excel/PDF server-side para R1-R7 con mismos filtros, fecha de generación y zona America/Costa_Rica. Filtros/paginación servidor, ningún KPI mutable ni duplicado de fuentes.

B6-01: intersección real de sesión/rango menos pausas superpuestas; límites Costa Rica. Distribuir sin modificar historia. Segundos de segmentos deben sumar worked_seconds. Implementación por diferencias de FLOOR del tiempo neto acumulado desde inicio a cada límite, evitando truncar cada segmento independientemente. Costo temporal = tarifa histórica × segundos del período / 3600, decimal, HALF UP monetario final. Sesiones abiertas se identifican como provisionales.

B6-02: stock, mínimos, pedidos activos/alertas y envíos pendientes son Situación actual / al momento de consulta, incluso con rango histórico. El rango filtra flujos, ventas, caja, rentabilidad, horas, movimientos y eventos de envío. No reconstruir situación histórica de inventario o cartera.

B6-03: si hay pedidos con costo incompleto en el conjunto, utilidad y margen globales indeterminados. Mostrar bloque Pedidos con información completa (cantidad, ingreso, costo, utilidad, margen) y Excluidos por información incompleta (cantidad, ingreso comercial, causas). Subtotal completo nunca se denomina utilidad global. Cobertura es indicador separado, no margen. Con todos completos se permite resultado global.

Tarifa empresarial continúa NULL, sin valor inventado. Reutilizar RLS/perfiles vigentes y confirmar permisos en servidor/exportaciones. Sin tablas financieras nuevas, cambios destructivos ni alteraciones de snapshots. Cierre condicionado a matriz sin pendientes funcionales, regresión, exportaciones y seguridad verificadas; commit feat: implement and validate phase 6 dashboard and reporting y tag v0.13-phase6-complete, sin sobrescribir.

## D-27 — Encargos, entrega prevista y tiempo por pedido

- El pedido admite un nombre corto desde la cotización. Se muestra primero en selectores y búsquedas, junto con cliente y número comercial. Si falta el nombre se usa el cliente o la referencia disponible. Se conservan los consecutivos y los pedidos anteriores.
- Al cotizar se puede indicar el tamaño de cada pieza en centímetros, también con decimales. Se conserva en la línea y se muestra junto a su precio y en el pedido. Piezas de medidas o precios distintos se cotizan en líneas independientes. La medida orienta la elección del precio, sin recargo ni cálculo automático por centímetro o por hora. Se mantiene la distinción entre precio comercial y costo interno.
- Al cotizar se pide la modalidad prevista (retiro, entrega personal o envío). Es una previsión comercial. En Envíos se propone al crear el registro desde un pedido confirmado. El envío real y sus transiciones siguen D-22. No se crea ni cobra automáticamente.
- Según B4-14, el importe de entrega que el taller cobra al cliente se indica explícitamente como línea comercial en CRC. Solo esa línea participa del total y del adelanto. Si el cliente paga aparte o no se cobra entrega, el pedido no incorpora ese importe. El gasto y su vínculo siguen separados.
- Se sustituye el límite de una sola sesión abierta por trabajador de B4-08. Un trabajador puede mantener varios pedidos en pausa y como máximo un reloj contando. Solo una sesión abierta por trabajador y pedido. Se pausa el pedido actual antes de iniciar o reanudar otro. Cada pedido conserva sus horas, pausas, actividad y tarifa. El control de solapes compara exclusivamente tramos trabajados, sin pausas. Se mantienen los bloqueos por pedido con sesiones abiertas, el historial, D-24 y los permisos.
- Se conserva la tarifa configurada de ₡600 por hora, editable en Configuración. Una modificación posterior solo afecta a nuevas sesiones.

## RF-CON-06 — Limpieza de pruebas (D-28)

La acción de reinicio comercial se separa del guardado habitual de Configuración. Muestra el alcance y los recuentos antes de confirmar, exige la contraseña del Administrador conectado y permite cancelar sin borrar. Si cambian los datos antes de confirmar se debe revisar de nuevo. Si quedan archivos pendientes, se pueden reintentar por separado sin limpiar nuevos registros. En las entradas de contraseña se permite mostrarla y ocultarla y se oculta por defecto.

En Ingresos y Gastos se priorizan importe, concepto y fecha. Los datos opcionales se agrupan para reducir el desplazamiento en móvil. Se mantienen permisos, procedencia de los cobros, tipos de cambio, comprobantes y trazabilidad.
