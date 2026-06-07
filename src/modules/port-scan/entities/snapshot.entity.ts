import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    ManyToOne,
    JoinColumn,
    CreateDateColumn,
    Index,
} from 'typeorm';
import { Target } from '../../targets/entities/target.entity';
import { Cve } from '../../cve-sync/entities/cve.entity';

@Entity('port_snapshots')
@Index(['ip_id', 'created_at']) //быстрая выборка снапшота по IP и дате
export class PortSnapshot {
    @PrimaryGeneratedColumn()
    id: number;

    //Ссылка на IP-адрес
    @ManyToOne(() => Target, { eager: false, onDelete: 'CASCADE' })
    @JoinColumn({ name: 'ip_id' })
    target: Target;

    @Column({ name: 'ip_id' })
    ip_id: number;

    //Номер порта
    @Column()
    port_number: number;

    //Протокол tcp или udp
    @Column({ length: 10 })
    protocol: 'tcp' | 'udp';

    @Column({ nullable: true, length: 100 })
    service_name?: string;

    @Column({ type: 'text', nullable: true })
    version_string?: string;

    @Column({ nullable: true, length: 100 })
    product?: string;

    @Column({ nullable: true, length: 50 })
    version?: string;

    @Column({ nullable: true, length: 100 })
    extrainfo?: string;

    @ManyToOne(() => Cve, { nullable: true, eager: false, onDelete: 'SET NULL' })
    @JoinColumn({ name: 'matched_cve_id', referencedColumnName: 'cve_id' })
    matchedCve?: Cve;

    @Column({ nullable: true, length: 50, name: 'matched_cve_id' })
    matched_cve_id?: string;

    @Column({ type: 'jsonb', nullable: true })
    cve_match_metadata?: Record<string, any>;

    @Column({ nullable: true, name: 'task_id' })
    task_id?: number;

    @CreateDateColumn()
    created_at: Date;
}
