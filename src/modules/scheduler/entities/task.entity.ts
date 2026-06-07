import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    Index,
    ManyToOne,
    JoinColumn,
} from 'typeorm';
import { Target } from '../../targets/entities/target.entity';

export type TaskStatus = 'pending' | 'active' | 'completed' | 'error';

@Entity('port_scan_tasks')
@Index(['status', 'created_at']) //быстрый выбор pending-задач по дате
export class PortScanTask {
    @PrimaryGeneratedColumn()
    id: number;

    @Column({
        type: 'enum',
        enum: ['pending', 'active', 'completed', 'error'],
        default: 'pending',
    })
    status: TaskStatus;

    @Column({ name: 'ip_id' })
    ip_id: number;

    @ManyToOne(() => Target, { nullable: false, onDelete: 'CASCADE' })
    @JoinColumn({ name: 'ip_id' })
    target: Target;

    @Column({ type: 'text', nullable: true })
    error_message?: string;

    @Column({ type: 'jsonb', nullable: true })
    metadata?: Record<string, any>;

    @CreateDateColumn()
    created_at: Date;

    @Column({ type: 'timestamp', nullable: true })
    started_at?: Date;

    @Column({ type: 'timestamp', nullable: true })
    finished_at?: Date;

    @Column({ type: 'integer', nullable: true })
    duration_ms?: number;
}

@Entity('cve_sync_tasks')
@Index(['status', 'created_at'])
export class CveSyncTask {
    @PrimaryGeneratedColumn()
    id: number;

    @Column({
        type: 'enum',
        enum: ['pending', 'active', 'completed', 'error'],
        default: 'pending',
    })
    status: TaskStatus;

    @Column({ type: 'text', nullable: true })
    error_message?: string;

    @Column({ type: 'jsonb', nullable: true })
    metadata?: Record<string, any>;

    @CreateDateColumn()
    created_at: Date;

    @Column({ type: 'timestamp', nullable: true })
    started_at?: Date;

    @Column({ type: 'timestamp', nullable: true })
    finished_at?: Date;

    @Column({ type: 'integer', nullable: true })
    duration_ms?: number;
}
