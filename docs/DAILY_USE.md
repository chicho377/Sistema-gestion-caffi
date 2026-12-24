# Uso diario de SIGCA

El pedido conecta la atención del cliente, el trabajo, los cobros y la entrega. Este ajuste de interfaz aplica RF-PED, RF-CLI, RF-DAS y D-19 a D-26. Se conservan permisos, cálculos y transiciones. No requiere migraciones.

- Inicio ofrece las acciones del día y ordena los encargos abiertos por fecha solicitada. La vista Resumen conserva períodos e indicadores por rol. Las existencias y el inventario se mantienen disponibles en Más.
- En móvil se suma Tiempo a los accesos de Inicio, Pedidos, Clientes y Más. En escritorio el menú separa los destinos diarios de las tareas ocasionales. Los dos tamaños ofrecen las mismas operaciones autorizadas.
- Nuevo pedido permite elegir o crear un cliente y añadir piezas personalizadas o de catálogo. Al guardar se crea una cotización. Confirmarla es una acción aparte y asigna el número comercial. Desde Clientes se puede abrir el historial o iniciar un pedido para esa persona.
- La ficha destaca el siguiente paso según el estado. El adelanto, los pagos y el saldo se conservan por separado. Se puede registrar tiempo en producción, pausar, continuar y finalizar. La tarifa se configura por Administración antes de trabajar. Inventario y correcciones se consultan cuando se necesitan.
- Las acciones opcionales y administrativas conservan sus validaciones. No hay cobros, confirmaciones, consumos o entregas automáticas. Los datos financieros globales se consultan exclusivamente desde las vistas autorizadas para Administración.

## Cómo registrar un encargo

1. En Inicio, pulsa **Nuevo pedido**. Selecciona a la persona o usa **Nuevo cliente**. Al guardarla quedará elegida sin borrar el pedido.
2. Indica la entrega solicitada. Elige una pieza del catálogo o una personalizada y pulsa **Agregar pieza**. Revisa cantidad y precio. Los colores, las notas y los descuentos están en los apartados desplegables.
3. Pulsa **Guardar cotización**. Cuando el cliente acepte, elige **Confirmar pedido**. Revisa el importe y el adelanto antes de confirmar.
4. En **Registrar un pago**, pulsa **Adelanto** o **Saldo total** para copiar el importe. También puedes escribir el monto recibido. Elige el método y confirma el pago.
5. Con el adelanto cubierto, pulsa **Empezar producción**. En el cronómetro pulsa **Iniciar**. Puedes indicar una pieza o actividad. Usa **Tiempo** para pausar, reanudar o finalizar aunque hayas cambiado de pantalla. Si falta la tarifa, Administración debe guardar el valor real en **Configuración**.
6. Finaliza las sesiones de trabajo antes de marcar el pedido como listo. Registra la entrega del pedido expresamente. Los datos del envío o retiro se gestionan por separado.

## Comprobaciones de la interfaz

- Pruebas locales de reglas y permisos en PostgreSQL, tipado, lint, compilación, auditoría de dependencias de producción y revisión de secretos en archivos y recursos del navegador.
- Pruebas de navegador con servicio simulado. Incluyen alta de cliente dentro del pedido, pieza personalizada, confirmación, adelanto, producción, pausa, recarga, reanudación, finalización, historial, acceso a cobro, gasto con pedido preseleccionado y ausencia de tarifa.
- Supabase de desarrollo con sesiones de ambos perfiles. Revisión de lectura sobre 22 vistas por perfil en 320, 375, 768, 1024 y 1440 px. Incluye fichas de pedidos en seis estados, horas, gastos, clientes, envíos y resumen. Las 220 comprobaciones de ancho pasaron sin desbordamiento horizontal de página.
- La validación del recorrido con escrituras usa datos simulados. No se generan clientes, pedidos, horas ni cobros en producción para esta revisión.
