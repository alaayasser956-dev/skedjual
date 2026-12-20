-- Remove AI chatbot tables and chat enums
DROP TABLE IF EXISTS public.chat_messages CASCADE;
DROP TABLE IF EXISTS public.chat_sessions CASCADE;
DROP TYPE IF EXISTS public.chat_role CASCADE;
DROP TYPE IF EXISTS public.chat_channel CASCADE;

-- Remove WhatsApp integration columns from profiles
ALTER TABLE public.profiles
  DROP COLUMN IF EXISTS whatsapp_enabled,
  DROP COLUMN IF EXISTS whatsapp_phone_number_id,
  DROP COLUMN IF EXISTS whatsapp_access_token,
  DROP COLUMN IF EXISTS whatsapp_verify_token,
  DROP COLUMN IF EXISTS whatsapp_display_number;
