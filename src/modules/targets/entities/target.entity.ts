import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    Index,
} from 'typeorm';

@Entity('targets')
export class Target {
    @PrimaryGeneratedColumn()
    id: number;

    //Уникальный IPv4-адрес цели
    @Index({ unique: true })
    @Column({ unique: true, length: 45 }) // до 45 символов с учётом IPv6
    ip_address: string;

    //Ставим флаг участвует ли IP в ежедневном сканировании
    @Column({ default: true })
    is_active: boolean;

    //Исходный ввод (IP или домен)
    @Column({ nullable: true, length: 255 })
    original_input: string;

    //Дата последнего успешного сканирования
    @Column({ nullable: true })
    last_scanned_at?: Date;

    @CreateDateColumn()
    created_at: Date;

    @UpdateDateColumn()
    updated_at: Date;
}
