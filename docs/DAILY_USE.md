# Uso diario de SIGCA

El pedido conecta la atención del cliente, el trabajo, los cobros y la entrega. Este ajuste de interfaz aplica RF-PED, RF-CLI, RF-DAS y D-19 a D-27. El cambio requiere las migraciones de sesiones por pedido y entrega cotizada.

- Inicio ofrece las acciones del día y ordena los encargos abiertos por fecha solicitada. La vista Resumen conserva períodos e indicadores por rol. Las existencias y el inventario se mantienen disponibles en Más.
- En móvil se suma Tiempo a los accesos de Inicio, Pedidos, Clientes y Más. En escritorio el menú separa los destinos diarios de las tareas ocasionales. Los dos tamaños ofrecen las mismas operaciones autorizadas.
- Nuevo pedido permite elegir o crear un cliente y añadir piezas personalizadas o de catálogo. Al guardar se crea una cotización. Confirmarla es una acción aparte y asigna el número comercial. Desde Clientes se puede abrir el historial o iniciar un pedido para esa persona.
- La ficha destaca el siguiente paso según el estado. El adelanto, los pagos y el saldo se conservan por separado. Se puede registrar tiempo en producción, pausar, continuar y finalizar. La tarifa se configura por Administración antes de trabajar. Inventario y correcciones se consultan cuando se necesitan.
- Las acciones opcionales y administrativas conservan sus validaciones. No hay cobros, confirmaciones, consumos o entregas automáticas. Los datos financieros globales se consultan exclusivamente desde las vistas autorizadas para Administración.

## Buscar y cambiar de pedido

- La búsqueda se actualiza al escribir. Cambiar una opción aplica el filtro al instante y vuelve a la primera página. Los filtros del listado se reflejan en la dirección de la página y se conservan al recargar. En un período personalizado se necesitan ambas fechas.
- En un gasto puedes buscar encargos mientras escribes y conservar el pedido vinculado hasta que elijas otro. Filtrar no guarda el gasto.
- Al tener sesiones abiertas, toca el cronómetro junto a tu inicial. El panel muestra cada pedido y el tiempo correspondiente. Elige uno para abrir su historial o ve a todos los tiempos. Cerrar el panel no pausa ni reanuda ningún reloj.
- Los filtros siguen consultando las fuentes del servidor con los permisos vigentes. La barra superior solo muestra sesiones propias. No cambia el registro de horas, su tarifa ni el esquema de datos.

## Cómo registrar un encargo

1. En Inicio, pulsa **Nuevo pedido**. Dale un nombre reconocible al encargo. Podrás buscarlo por ese nombre, por cliente o por número. Selecciona a la persona o usa **Nuevo cliente**. Al guardarla quedará elegida sin borrar el pedido.
2. Elige **Retiro**, **Entrega personal** o **Envío** y la fecha. Si incluyes el transporte en el precio, marca **Cobrar entrega al cliente** y escribe el importe una sola vez. Si el cliente paga el transporte por su cuenta, deja la casilla sin marcar. Elige una pieza del catálogo o una personalizada y pulsa **Agregar pieza**. Indica su tamaño en cm y el precio por unidad. Para dos amigurumis de 5 y 15 cm agrega dos piezas con sus precios respectivos. La medida es opcional y admite decimales. Las horas y el tamaño no cambian el precio automáticamente. Los colores, las notas y los descuentos están en los apartados desplegables.
3. Pulsa **Guardar cotización**. Cuando el cliente acepte, elige **Confirmar pedido**. Revisa el importe y el adelanto antes de confirmar.
4. En **Registrar un pago**, pulsa **Adelanto** o **Saldo total** para copiar el importe. También puedes escribir el monto recibido. Elige el método y confirma el pago.
5. Con el adelanto cubierto, pulsa **Empezar producción**. En el cronómetro pulsa **Iniciar**. Puedes indicar una pieza o actividad. Usa **Tiempo** para pausar, reanudar o finalizar aunque hayas cambiado de pantalla. Pausa el pedido A antes de iniciar B. Al pausar B, verás ambos en **Tiempo** y podrás reanudar el que elijas. Cada pedido conserva sus minutos y las pausas no cuentan. La tarifa de ₡600 por hora se mantiene en **Configuración** y solo afecta al costo interno.
6. Finaliza las sesiones de trabajo antes de marcar el pedido como listo. Registra la entrega del pedido expresamente. En **Envío o retiro** se propone la modalidad cotizada. Guarda la entrega cuando corresponda. Su costo interno y los gastos se gestionan por separado.

## Comprobaciones de la interfaz

- Pruebas locales de reglas y permisos en PostgreSQL, tipado, lint, compilación, auditoría de dependencias de producción y revisión de secretos en archivos y recursos del navegador.
- Pruebas de navegador con servicio simulado. Incluyen alta de cliente dentro del pedido, pieza personalizada, confirmación, adelanto, producción, pausa, recarga, reanudación, finalización, historial, acceso a cobro, gasto con pedido preseleccionado y ausencia de tarifa.
- Supabase de desarrollo con sesiones de ambos perfiles. Revisión de lectura sobre 22 vistas por perfil en 320, 375, 768, 1024 y 1440 px. Incluye fichas de pedidos en seis estados, horas, gastos, clientes, envíos y resumen. Las 220 comprobaciones de ancho pasaron sin desbordamiento horizontal de página.
- El recorrido completo en navegador usa datos simulados. Las pruebas de D-27 cubren el tamaño decimal, el resumen por pieza, el cambio de envío a retiro y la modalidad propuesta en Envíos. También comprueban el cambio entre dos pedidos de una misma persona, la recarga y la reanudación del más antiguo.
- En Supabase DEV, `tests/daily-orders-real.mjs` guardó y confirmó dos pedidos de prueba, de 5 cm y de 15 cm. Uno tuvo retiro y el otro un cargo de entrega. Se verificaron el precio, la modalidad y la medida recibida en cada línea. Con dos sesiones del mismo trabajador, solo una reanudación simultánea tuvo éxito. La otra recibió un conflicto. Los dos relojes conservaron tiempos separados. Se finalizaron y se cancelaron ambos pedidos de prueba. La tarifa temporal de DEV se restauró a su estado previo.
- En producción solo se valida la navegación y el cálculo en pantalla sin guardar pedidos, horas ni cobros de prueba. La tarifa configurada se conserva.
