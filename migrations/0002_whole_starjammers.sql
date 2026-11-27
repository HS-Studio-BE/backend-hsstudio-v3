CREATE TABLE `user` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`EMAIL` varchar(255) NOT NULL,
	`NAME` varchar(120) NOT NULL,
	`PASSWORD` varchar(255) NOT NULL,
	`ACTIVE` boolean NOT NULL DEFAULT true,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `user_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_user_email_unique` UNIQUE(`EMAIL`)
);
--> statement-breakpoint
ALTER TABLE `photo` ADD `STORAGE_KEY` varchar(255);--> statement-breakpoint
ALTER TABLE `photo` ADD `CREATED_AT` timestamp DEFAULT (now()) NOT NULL;