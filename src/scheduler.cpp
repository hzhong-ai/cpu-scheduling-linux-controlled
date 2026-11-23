#include "scheduler.h"
#include <iostream>
#include <cstdio>
#include <iomanip>

Scheduler::Scheduler(int last_inst, const std::vector<Process>& procs)
    : last_instant(last_inst), processes(procs) {
    timeline.resize(last_instant, std::vector<char>(processes.size(), ' '));
}

void Scheduler::fill_in_wait_time() {
    for (size_t i = 0; i < processes.size(); i++) {
        int arr = processes[i].arrival_time;
        int fin = processes[i].finish_time;
        for (int k = arr; k < fin && k < last_instant; k++) {
            if (timeline[k][i] != '*') {
                timeline[k][i] = '.';
            }
        }
    }
}

void Scheduler::print_timeline() const {
    std::cout << get_name() << "  ";
    for (int i = 0; i <= last_instant; i++) {
        std::cout << (i % 10) << " ";
    }
    std::cout << "\n------------------------------------------------\n";
    for (size_t i = 0; i < processes.size(); i++) {
        std::cout << processes[i].name << "     |";
        for (int j = 0; j < last_instant; j++) {
            std::cout << timeline[j][i] << "|";
        }
        std::cout << " \n";
    }
    std::cout << "------------------------------------------------\n";
}

void Scheduler::print_stats() const {
    std::cout << get_name() << "\n";
    std::cout << "Process    ";
    for (const auto& p : processes) {
        std::cout << "|  " << p.name << "  ";
    }
    std::cout << "|\n";

    std::cout << "Arrival    ";
    for (const auto& p : processes) {
        printf("|%3d  ", p.arrival_time);
    }
    std::cout << "|\n";

    std::cout << "Service    |";
    for (const auto& p : processes) {
        printf("%3d  |", p.service_time);
    }
    std::cout << " Mean|\n";

    std::cout << "Finish     ";
    for (const auto& p : processes) {
        printf("|%3d  ", p.finish_time);
    }
    std::cout << "|-----|\n";

    std::cout << "Turnaround |";
    int sum_tat = 0;
    for (const auto& p : processes) {
        printf("%3d  |", p.turnaround_time);
        sum_tat += p.turnaround_time;
    }
    float avg_tat = (1.0f * sum_tat) / processes.size();
    if (avg_tat >= 10.0f)
        printf("%2.2f|\n", avg_tat);
    else
        printf(" %2.2f|\n", avg_tat);

    std::cout << "NormTurn   |";
    float sum_norm = 0;
    for (const auto& p : processes) {
        if (p.norm_turn >= 10.0f)
            printf("%2.2f|", p.norm_turn);
        else
            printf(" %2.2f|", p.norm_turn);
        sum_norm += p.norm_turn;
    }
    float avg_norm = (1.0f * sum_norm) / processes.size();
    if (avg_norm >= 10.0f)
        printf("%2.2f|\n", avg_norm);
    else
        printf(" %2.2f|\n", avg_norm);
}

const std::vector<std::vector<char>>& Scheduler::get_timeline() const {
    return timeline;
}

const std::vector<Process>& Scheduler::get_processes() const {
    return processes;
}
