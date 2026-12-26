import { test } from "node:test";
import assert from "node:assert/strict";
import { quantity, hasQuantity, stockLabel, valuation } from "../src/features/inventory/presentation.ts";

test("Taller · las cantidades se leen con coma y conservan hasta el último decimal",()=>{
  assert.equal(quantity("0.0001"),"0,0001");
  assert.equal(quantity("25.5000"),"25,5");
  assert.equal(quantity("120.0000"),"120");
  assert.equal(quantity("0.00001230"),"0,0000123");
  assert.equal(hasQuantity("0.0000"),false);
  assert.equal(hasQuantity("0.0001"),true);
  assert.equal(stockLabel("0.0000",true),"Sin existencias");
  assert.equal(stockLabel("0.0001",true),"En el mínimo o por debajo");
  assert.equal(stockLabel("2",false),"Disponible");
});

test("Taller · el resumen de valoración distingue falta de existencias, cero y fracciones de céntimo",()=>{
  assert.equal(valuation(null),"Sin existencias");
  assert.equal(valuation("0.00000000"),"₡0,00");
  assert.equal(valuation("0.00000001"),"Menos de ₡0,01");
  assert.equal(valuation("0.00500000"),"₡0,01");
  assert.equal(valuation("9.99500000"),"₡10,00");
  assert.equal(valuation("5.12499999"),"₡5,12");
});
