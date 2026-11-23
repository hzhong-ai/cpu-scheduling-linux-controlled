#ifndef PARSER_H
#define PARSER_H

#include <string>
#include <vector>
#include <utility>
#include "process.h"

struct ParseResult {
    std::string operation;
    int last_instant;
    int process_count;
    std::vector<std::pair<char, int>> algorithms;
    std::vector<Process> processes;
};

class Parser {
public:
    static ParseResult parse_from_cin();
    static ParseResult parse_from_string(const std::string& input);
};

#endif
