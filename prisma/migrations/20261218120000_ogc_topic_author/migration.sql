-- ÖÇG konusunu kimin girdiği: programda (son giren) ve etüt geçmişinde (etüt anındaki)
ALTER TABLE "study_group_sessions" ADD COLUMN IF NOT EXISTS "topicSetById" TEXT;
ALTER TABLE "study_group_sessions" ADD COLUMN IF NOT EXISTS "topicSetByName" TEXT;
ALTER TABLE "study_group_sessions" ADD COLUMN IF NOT EXISTS "topicSetAt" TIMESTAMP(3);
ALTER TABLE "etut_history" ADD COLUMN IF NOT EXISTS "topicSetByName" TEXT;
