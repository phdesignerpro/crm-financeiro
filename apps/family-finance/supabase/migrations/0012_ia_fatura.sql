-- v0.7.5: leitura de fatura em PDF por IA (plano B). Mesma reserva atômica de cota das notas fiscais, em recurso separado.
alter table public.ai_usage drop constraint ai_usage_feature_check;
alter table public.ai_usage add constraint ai_usage_feature_check check (feature in ('receipt','invoice_pdf'));
