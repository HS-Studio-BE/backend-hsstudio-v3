CREATE TABLE `artist` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`SLUG` varchar(120) NOT NULL,
	`NAME` varchar(255) NOT NULL,
	`ROLE` varchar(120) NOT NULL,
	`GENRES` json NOT NULL,
	`ABOUT` json NOT NULL,
	CONSTRAINT `artist_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_artist_slug_unique` UNIQUE(`SLUG`)
);
--> statement-breakpoint
CREATE TABLE `photo` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`SRC` varchar(500) NOT NULL,
	`LARGE` varchar(500) NOT NULL,
	`WIDTH` int,
	`HEIGHT` int,
	`ALT` json,
	CONSTRAINT `photo_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_photo_src_unique` UNIQUE(`SRC`)
);
--> statement-breakpoint
CREATE TABLE `post` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`SLUG` varchar(160) NOT NULL,
	`TYPE` varchar(20) NOT NULL,
	`STATUS` varchar(20) NOT NULL DEFAULT 'draft',
	`DATE` date NOT NULL,
	`READ_MIN` smallint,
	`VENUE_ID` bigint,
	`ARTIST_ID` bigint,
	`TAGS` json NOT NULL,
	`TITLE` json NOT NULL,
	`EXCERPT` json NOT NULL,
	`BODY` json NOT NULL,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	`UPDATED_AT` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `post_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_post_slug_unique` UNIQUE(`SLUG`)
);
--> statement-breakpoint
CREATE TABLE `post_photo` (
	`POST_ID` bigint NOT NULL,
	`POSITION` smallint NOT NULL,
	`PHOTO_ID` bigint NOT NULL,
	CONSTRAINT `post_photo_POST_ID_POSITION_pk` PRIMARY KEY(`POST_ID`,`POSITION`)
);
--> statement-breakpoint
CREATE TABLE `venue` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`SLUG` varchar(120) NOT NULL,
	`NAME` varchar(255) NOT NULL,
	`CITY` varchar(255) NOT NULL,
	`TYPE` json NOT NULL,
	`URL` varchar(500),
	`ABOUT` json NOT NULL,
	CONSTRAINT `venue_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_venue_slug_unique` UNIQUE(`SLUG`)
);
--> statement-breakpoint
ALTER TABLE `post` ADD CONSTRAINT `post_VENUE_ID_venue_ID_fk` FOREIGN KEY (`VENUE_ID`) REFERENCES `venue`(`ID`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `post` ADD CONSTRAINT `post_ARTIST_ID_artist_ID_fk` FOREIGN KEY (`ARTIST_ID`) REFERENCES `artist`(`ID`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `post_photo` ADD CONSTRAINT `post_photo_POST_ID_post_ID_fk` FOREIGN KEY (`POST_ID`) REFERENCES `post`(`ID`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `post_photo` ADD CONSTRAINT `post_photo_PHOTO_ID_photo_ID_fk` FOREIGN KEY (`PHOTO_ID`) REFERENCES `photo`(`ID`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_post_status_date` ON `post` (`STATUS`,`DATE`);